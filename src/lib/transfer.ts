import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { decodeSignal, encodeSignal } from "@/lib/offline-signal";

/** Taille d'un message : la plus grande que les deux navigateurs acceptent, 64 Ko à défaut. */
const CHUNK_MIN = 64 * 1024;
const CHUNK_MAX = 256 * 1024;
/** Le fichier est lu par gros blocs pour ne pas attendre le disque à chaque message. */
const READ_BLOCK = 8 * 1024 * 1024;
// Chrome ferme le canal au-delà de 16 Mo en attente : on reste nettement en dessous.
const BUFFER_HIGH = 8 * 1024 * 1024;
const BUFFER_LOW = 2 * 1024 * 1024;
const CONSOLIDATE = 32 * 1024 * 1024;

export type ConnState = "waiting" | "connecting" | "connected";
export type ItemStatus = "queued" | "transferring" | "done" | "error" | "cancelled";
export type RouteKind = "local" | "internet" | "relay";

export interface TransferItem {
  id: string;
  dir: "out" | "in";
  kind: "file" | "text";
  name: string;
  size: number;
  mime: string;
  transferred: number;
  status: ItemStatus;
  speed: number;
  at: number;
  url?: string;
  blob?: Blob;
  text?: string;
  file?: File;
  error?: string;
}

type Ctrl =
  | { t: "hello"; name: string }
  | { t: "meta"; id: string; name: string; size: number; mime: string }
  | { t: "end"; id: string }
  | { t: "ack"; id: string; ok: boolean }
  | { t: "cancel"; id: string }
  | { t: "text"; id: string; text: string };

interface Sig {
  from: string;
  kind: "hello" | "offer" | "answer" | "ice" | "bye";
  data?: unknown;
}

interface Incoming {
  item: TransferItem;
  parts: BlobPart[];
  buf: ArrayBuffer[];
  bufSize: number;
}

const INTERRUPTED = "Connexion interrompue";
const newId = () => crypto.randomUUID();

/**
 * Liaison directe entre deux appareils : la signalisation passe par un canal temps réel,
 * les fichiers transitent uniquement par le canal WebRTC chiffré, octet par octet.
 */
export class PeerSession {
  state: ConnState = "waiting";
  peerName: string | null = null;
  route: RouteKind | null = null;
  items: TransferItem[] = [];
  signalReady = false;
  /** Liaisons hors ligne qui ont échoué ou se sont coupées. */
  failures = 0;

  private readonly id = newId();
  private channel: RealtimeChannel | null = null;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private peerId: string | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private helloTimer: ReturnType<typeof setInterval> | null = null;
  private notifyTimer: ReturnType<typeof setTimeout> | null = null;
  private negotiationStart = 0;
  private pumping = false;
  private incoming: Incoming | null = null;
  private meter = new Map<string, { t: number; b: number }>();
  private destroyed = false;

  constructor(
    /** Code de session en ligne ; null en mode hors ligne (liaison par double scan). */
    private readonly code: string | null,
    private readonly name: string,
    private readonly onChange: () => void,
  ) {}

  start() {
    if (!this.code) return;
    const channel = supabase.channel(`fluxo-${this.code}`, {
      config: { broadcast: { self: false } },
    });
    this.channel = channel;
    channel.on("broadcast", { event: "sig" }, ({ payload }) => {
      void this.handleSig(payload as Sig);
    });
    channel.subscribe((status) => {
      if (this.destroyed) return;
      this.signalReady = status === "SUBSCRIBED";
      if (status === "SUBSCRIBED") this.sig("hello");
      this.notify();
    });
    this.helloTimer = setInterval(() => {
      if (this.state === "connected") return;
      if (this.state === "connecting" && Date.now() - this.negotiationStart > 12_000) {
        this.resetPeer();
      }
      this.sig("hello");
    }, 1000);
  }

  destroy() {
    this.destroyed = true;
    this.sig("bye");
    if (this.helloTimer) clearInterval(this.helloTimer);
    if (this.notifyTimer) clearTimeout(this.notifyTimer);
    this.closePeer();
    if (this.channel) void supabase.removeChannel(this.channel);
    this.channel = null;
    for (const it of this.items) if (it.url) URL.revokeObjectURL(it.url);
  }

  // ---------- API publique ----------

  sendFiles(files: File[]) {
    for (const file of files) {
      this.items.push({
        id: newId(),
        dir: "out",
        kind: "file",
        name: file.webkitRelativePath || file.name,
        size: file.size,
        mime: file.type || "application/octet-stream",
        transferred: 0,
        status: "queued",
        speed: 0,
        at: Date.now(),
        file,
      });
    }
    this.notify();
    void this.pump();
  }

  sendText(text: string): boolean {
    if (!this.send({ t: "text", id: newId(), text })) return false;
    this.items.push({
      id: newId(),
      dir: "out",
      kind: "text",
      name: "Message",
      size: text.length,
      mime: "text/plain",
      transferred: text.length,
      status: "done",
      speed: 0,
      at: Date.now(),
      text,
    });
    this.notify();
    return true;
  }

  cancel(id: string) {
    const it = this.items.find((i) => i.id === id);
    if (!it || (it.status !== "queued" && it.status !== "transferring")) return;
    if (it.status === "transferring") this.send({ t: "cancel", id });
    it.status = "cancelled";
    it.speed = 0;
    if (this.incoming?.item.id === id) this.incoming = null;
    this.notify();
  }

  retry(id: string) {
    const it = this.items.find((i) => i.id === id);
    if (!it || it.dir !== "out" || !it.file) return;
    it.status = "queued";
    it.transferred = 0;
    delete it.error;
    this.notify();
    void this.pump();
  }

  remove(id: string) {
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    if (it.status === "queued" || it.status === "transferring") this.cancel(id);
    if (it.url) URL.revokeObjectURL(it.url);
    this.items = this.items.filter((i) => i.id !== id);
    this.notify();
  }

  clearFinished() {
    for (const it of this.items) {
      if (it.status !== "queued" && it.status !== "transferring" && it.url) {
        URL.revokeObjectURL(it.url);
      }
    }
    this.items = this.items.filter((i) => i.status === "queued" || i.status === "transferring");
    this.notify();
  }

  // ---------- Liaison hors ligne : les deux descriptions s'échangent par QR codes ----------

  /** Premier appareil : prépare la liaison et renvoie le contenu de son QR code. */
  async createOfferCode(): Promise<string> {
    const pc = this.createPc("local");
    this.setupDc(pc.createDataChannel("fluxo", { ordered: true }));
    await pc.setLocalDescription(await pc.createOffer());
    return this.localCode(pc);
  }

  /** Second appareil : lit le QR code du premier et renvoie celui de la réponse. */
  async acceptOfferCode(text: string): Promise<string> {
    const offer = decodeSignal(text);
    if (!offer || offer.type !== "offer") throw new Error("QR code invalide");
    const pc = this.createPc("local");
    pc.ondatachannel = (e) => {
      if (this.pc === pc) this.setupDc(e.channel);
    };
    await pc.setRemoteDescription(offer);
    await pc.setLocalDescription(await pc.createAnswer());
    return this.localCode(pc);
  }

  /** Premier appareil : lit le QR code de réponse, la liaison s'établit. */
  async acceptAnswerCode(text: string): Promise<void> {
    const answer = decodeSignal(text);
    const pc = this.pc;
    if (!pc || !answer || answer.type !== "answer" || pc.signalingState !== "have-local-offer") {
      throw new Error("QR code invalide");
    }
    await pc.setRemoteDescription(answer);
  }

  cancelPairing() {
    if (this.state === "connected") return;
    this.closePeer();
    this.state = "waiting";
    this.notify(true);
  }

  private async localCode(pc: RTCPeerConnection): Promise<string> {
    if (pc.iceGatheringState !== "complete") {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 2500);
        pc.addEventListener("icegatheringstatechange", () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(timer);
            resolve();
          }
        });
      });
    }
    if (this.pc !== pc || !pc.localDescription) throw new Error("Liaison annulée");
    return encodeSignal(pc.localDescription);
  }

  // ---------- Signalisation ----------

  private sig(kind: Sig["kind"], data?: unknown) {
    if (!this.channel || !this.signalReady) return;
    void this.channel.send({
      type: "broadcast",
      event: "sig",
      payload: { from: this.id, kind, data },
    });
  }

  private async handleSig(m: Sig) {
    if (this.destroyed || !m || m.from === this.id) return;
    if (m.kind === "bye") {
      if (m.from === this.peerId) this.resetPeer();
      return;
    }
    if (this.state === "connected") return;
    if (this.peerId && m.from !== this.peerId && this.state === "connecting") return;
    try {
      if (m.kind === "hello") {
        if (this.state === "waiting" && this.id > m.from) await this.startOffer(m.from);
      } else if (m.kind === "offer") {
        if (this.id < m.from) await this.acceptOffer(m.from, m.data as RTCSessionDescriptionInit);
      } else if (m.kind === "answer") {
        const pc = this.pc;
        if (pc && m.from === this.peerId && pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(m.data as RTCSessionDescriptionInit);
          await this.flushIce(pc);
        }
      } else if (m.kind === "ice") {
        const pc = this.pc;
        if (!pc || m.from !== this.peerId) return;
        const cand = m.data as RTCIceCandidateInit;
        if (pc.remoteDescription) await pc.addIceCandidate(cand);
        else this.pendingIce.push(cand);
      }
    } catch (err) {
      console.warn("Signalisation", err);
      this.resetPeer();
    }
  }

  private async flushIce(pc: RTCPeerConnection) {
    const list = this.pendingIce;
    this.pendingIce = [];
    for (const c of list) await pc.addIceCandidate(c);
  }

  private createPc(peerId: string): RTCPeerConnection {
    this.closePeer();
    const pc = new RTCPeerConnection({
      // Hors ligne, seules les adresses du réseau local servent.
      iceServers: this.code
        ? [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }]
        : [],
    });
    this.pc = pc;
    this.peerId = peerId;
    this.state = "connecting";
    this.negotiationStart = Date.now();
    pc.onicecandidate = (e) => {
      if (e.candidate && this.pc === pc) this.sig("ice", e.candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      // Hors ligne, la liaison attend le second scan : seule une vraie rupture compte.
      const fatal =
        this.code || this.state === "connected"
          ? ["failed", "disconnected", "closed"]
          : ["failed", "closed"];
      if (fatal.includes(pc.connectionState)) this.resetPeer();
    };
    this.notify();
    return pc;
  }

  private async startOffer(peerId: string) {
    const pc = this.createPc(peerId);
    this.setupDc(pc.createDataChannel("fluxo", { ordered: true }));
    const offer = await pc.createOffer();
    if (this.pc !== pc) return;
    await pc.setLocalDescription(offer);
    this.sig("offer", { type: offer.type, sdp: offer.sdp });
  }

  private async acceptOffer(peerId: string, offer: RTCSessionDescriptionInit) {
    const pc = this.createPc(peerId);
    pc.ondatachannel = (e) => {
      if (this.pc === pc) this.setupDc(e.channel);
    };
    await pc.setRemoteDescription(offer);
    if (this.pc !== pc) return;
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.sig("answer", { type: answer.type, sdp: answer.sdp });
    await this.flushIce(pc);
  }

  private setupDc(dc: RTCDataChannel) {
    this.dc = dc;
    dc.binaryType = "arraybuffer";
    dc.bufferedAmountLowThreshold = BUFFER_LOW;
    dc.onopen = () => {
      if (this.dc !== dc) return;
      this.state = "connected";
      // Reprise automatique des envois coupés par une perte de connexion.
      for (const it of this.items) {
        if (it.dir === "out" && it.status === "error" && it.error === INTERRUPTED) {
          it.status = "queued";
          it.transferred = 0;
          it.speed = 0;
          delete it.error;
        }
      }
      this.send({ t: "hello", name: this.name });
      void this.detectRoute();
      this.notify();
      void this.pump();
    };
    dc.onclose = () => {
      if (this.dc === dc) this.resetPeer();
    };
    dc.onmessage = (e: MessageEvent) => {
      if (this.dc !== dc) return;
      if (typeof e.data === "string") this.handleCtrl(JSON.parse(e.data) as Ctrl);
      else this.handleChunk(e.data as ArrayBuffer);
    };
  }

  private closePeer() {
    const { dc, pc } = this;
    this.dc = null;
    this.pc = null;
    if (dc) {
      dc.onopen = dc.onclose = dc.onmessage = null;
      try {
        dc.close();
      } catch {
        /* déjà fermé */
      }
    }
    if (pc) {
      pc.onicecandidate = pc.onconnectionstatechange = pc.ondatachannel = null;
      pc.close();
    }
    this.peerId = null;
    this.pendingIce = [];
    this.incoming = null;
  }

  private resetPeer() {
    this.closePeer();
    if (!this.code) this.failures++;
    this.state = "waiting";
    this.peerName = null;
    this.route = null;
    for (const it of this.items) {
      if (it.status === "transferring") {
        it.status = "error";
        it.speed = 0;
        it.error = INTERRUPTED;
      }
    }
    this.notify();
  }

  private async detectRoute() {
    const pc = this.pc;
    if (!pc) return;
    try {
      const stats = await pc.getStats();
      const all = new Map<string, Record<string, unknown>>();
      stats.forEach((s: Record<string, unknown>) => all.set(String(s["id"]), s));
      let pairId: unknown;
      for (const s of all.values()) {
        if (s["type"] === "transport" && s["selectedCandidatePairId"]) {
          pairId = s["selectedCandidatePairId"];
        }
      }
      let pair = typeof pairId === "string" ? all.get(pairId) : undefined;
      if (!pair) {
        for (const s of all.values()) {
          if (s["type"] === "candidate-pair" && s["state"] === "succeeded" && s["nominated"]) {
            pair = s;
          }
        }
      }
      const local = pair ? all.get(String(pair["localCandidateId"])) : undefined;
      const remote = pair ? all.get(String(pair["remoteCandidateId"])) : undefined;
      const types = [local?.["candidateType"], remote?.["candidateType"]];
      if (this.pc !== pc) return;
      this.route = types.includes("relay")
        ? "relay"
        : types.every((t) => t === "host")
          ? "local"
          : "internet";
      this.notify();
    } catch {
      /* statistique facultative */
    }
  }

  // ---------- Transfert ----------

  private send(msg: Ctrl): boolean {
    const dc = this.dc;
    if (!dc || dc.readyState !== "open") return false;
    try {
      dc.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  private waitForDrain(dc: RTCDataChannel): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        dc.removeEventListener("bufferedamountlow", done);
        dc.removeEventListener("close", done);
        resolve();
      };
      const timer = setTimeout(done, 1000);
      dc.addEventListener("bufferedamountlow", done);
      dc.addEventListener("close", done);
    });
  }

  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      for (;;) {
        const dc = this.dc;
        if (!dc || dc.readyState !== "open") break;
        const next = this.items.find((i) => i.dir === "out" && i.kind === "file" && i.status === "queued");
        if (!next) break;
        await this.sendOne(next, dc);
      }
    } finally {
      this.pumping = false;
    }
  }

  private async sendOne(item: TransferItem, dc: RTCDataChannel) {
    const file = item.file;
    if (!file) return;
    item.status = "transferring";
    item.transferred = 0;
    this.meter.set(item.id, { t: performance.now(), b: 0 });
    this.send({ t: "meta", id: item.id, name: item.name, size: item.size, mime: item.mime });
    this.notify();
    const limit = this.pc?.sctp?.maxMessageSize ?? CHUNK_MIN;
    const chunk = Math.max(CHUNK_MIN, Math.min(CHUNK_MAX, limit));
    const alive = () =>
      item.status === "transferring" && this.dc === dc && dc.readyState === "open";
    let offset = 0;
    try {
      // Le bloc suivant est lu pendant que le bloc courant part.
      let reading = file.slice(0, READ_BLOCK).arrayBuffer();
      while (offset < file.size) {
        const block = await reading;
        const nextStart = offset + block.byteLength;
        if (nextStart < file.size) {
          reading = file.slice(nextStart, nextStart + READ_BLOCK).arrayBuffer();
          reading.catch(() => undefined);
        }
        for (let pos = 0; pos < block.byteLength; pos += chunk) {
          while (alive() && dc.bufferedAmount > BUFFER_HIGH) await this.waitForDrain(dc);
          if (!alive()) return;
          const part = new Uint8Array(block, pos, Math.min(chunk, block.byteLength - pos));
          dc.send(part);
          item.transferred = offset + pos + part.byteLength;
          this.measure(item);
          this.notify();
        }
        offset = nextStart;
      }
      if (!alive()) return;
      this.send({ t: "end", id: item.id });
    } catch (err) {
      console.warn("Envoi", err);
      if (item.status === "transferring") {
        item.status = "error";
        item.error = "Lecture du fichier impossible";
        item.speed = 0;
        this.send({ t: "cancel", id: item.id });
        this.notify();
      }
    }
  }

  private measure(item: TransferItem) {
    const now = performance.now();
    const m = this.meter.get(item.id);
    if (!m) {
      this.meter.set(item.id, { t: now, b: item.transferred });
      return;
    }
    const dt = now - m.t;
    if (dt < 400) return;
    const inst = ((item.transferred - m.b) / dt) * 1000;
    item.speed = item.speed ? item.speed * 0.6 + inst * 0.4 : inst;
    this.meter.set(item.id, { t: now, b: item.transferred });
  }

  private handleCtrl(msg: Ctrl) {
    switch (msg.t) {
      case "hello":
        this.peerName = msg.name;
        break;
      case "meta":
        // Un renvoi remplace la tentative précédente du même fichier.
        this.items = this.items.filter((i) => i.id !== msg.id);
        this.incoming = {
          item: {
            id: msg.id,
            dir: "in",
            kind: "file",
            name: msg.name,
            size: msg.size,
            mime: msg.mime,
            transferred: 0,
            status: "transferring",
            speed: 0,
            at: Date.now(),
          },
          parts: [],
          buf: [],
          bufSize: 0,
        };
        this.items.push(this.incoming.item);
        break;
      case "end": {
        const inc = this.incoming;
        if (!inc || inc.item.id !== msg.id) break;
        this.incoming = null;
        const it = inc.item;
        if (inc.buf.length) inc.parts.push(new Blob(inc.buf));
        const ok = it.transferred === it.size;
        it.speed = 0;
        if (ok) {
          it.blob = new Blob(inc.parts, { type: it.mime });
          it.url = URL.createObjectURL(it.blob);
          it.status = "done";
        } else {
          it.status = "error";
          it.error = "Fichier incomplet";
        }
        this.send({ t: "ack", id: it.id, ok });
        break;
      }
      case "ack": {
        const it = this.items.find((i) => i.id === msg.id);
        if (it && it.status === "transferring") {
          it.speed = 0;
          if (msg.ok) it.status = "done";
          else {
            it.status = "error";
            it.error = "Fichier incomplet à l'arrivée";
          }
        }
        break;
      }
      case "cancel": {
        const it = this.items.find((i) => i.id === msg.id);
        if (it && it.status === "transferring") {
          it.status = "cancelled";
          it.speed = 0;
        }
        if (this.incoming?.item.id === msg.id) this.incoming = null;
        break;
      }
      case "text":
        this.items.push({
          id: msg.id,
          dir: "in",
          kind: "text",
          name: "Message",
          size: msg.text.length,
          mime: "text/plain",
          transferred: msg.text.length,
          status: "done",
          speed: 0,
          at: Date.now(),
          text: msg.text,
        });
        break;
    }
    this.notify(true);
  }

  private handleChunk(data: ArrayBuffer) {
    const inc = this.incoming;
    if (!inc || inc.item.status !== "transferring") return;
    inc.buf.push(data);
    inc.bufSize += data.byteLength;
    inc.item.transferred += data.byteLength;
    if (inc.bufSize >= CONSOLIDATE) {
      inc.parts.push(new Blob(inc.buf));
      inc.buf = [];
      inc.bufSize = 0;
    }
    this.measure(inc.item);
    this.notify();
  }

  private notify(immediate = false) {
    if (this.destroyed) return;
    if (immediate) {
      if (this.notifyTimer) clearTimeout(this.notifyTimer);
      this.notifyTimer = null;
      this.onChange();
      return;
    }
    if (this.notifyTimer) return;
    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null;
      if (!this.destroyed) this.onChange();
    }, 80);
  }
}
