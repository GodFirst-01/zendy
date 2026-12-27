import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  FolderUp,
  Link2,
  Loader2,
  RotateCcw,
  ScanLine,
  Send,
  Share2,
  Trash2,
  UploadCloud,
  Wifi,
  X,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Logo } from "@/components/fluxo/Logo";
import { OfflinePairing } from "@/components/fluxo/OfflinePairing";
import { QrScannerDialog } from "@/components/fluxo/QrScannerDialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { usePeerSession } from "@/hooks/use-peer-session";
import { formatBytes, formatDuration } from "@/lib/format";
import type { PeerSession, RouteKind, TransferItem } from "@/lib/transfer";
import { cn } from "@/lib/utils";

const routeLabel: Record<RouteKind, string> = {
  local: "Réseau local direct",
  internet: "Liaison directe par Internet",
  relay: "Liaison relayée",
};

type Filter = "all" | "out" | "in";

/** `code` vaut null en mode hors ligne : la liaison se fait alors par double scan. */
export function SessionView({ code }: { code: string | null }) {
  const session = usePeerSession(code);
  const [link, setLink] = useState("");
  const [dragging, setDragging] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [text, setText] = useState("");
  const [scanning, setScanning] = useState(false);
  const navigate = useNavigate();
  const host = link ? new URL(link).host : "";

  const onScanned = (scanned: string) => {
    setScanning(false);
    if (scanned === code) {
      toast.info("C'est le QR code de cet appareil. Scannez-le avec l'autre appareil.");
      return;
    }
    void navigate({ to: "/s/$code", params: { code: scanned } });
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  useEffect(() => setLink(code ? `${window.location.origin}/s/${code}` : ""), [code]);
  useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  const state = session?.state ?? "waiting";
  const connected = state === "connected";
  const items = session?.items ?? [];
  const active = items.some((i) => i.status === "transferring");

  const pending = items.filter(
    (i) => i.kind === "file" && (i.status === "queued" || i.status === "transferring"),
  );
  const pendingCount = pending.length;
  const pendingBytes = pending.reduce((sum, i) => sum + i.size - i.transferred, 0);

  // Prévient quand les appareils se relient ou se séparent.
  const wasConnected = useRef(false);
  useEffect(() => {
    if (connected && !wasConnected.current) toast.success("Appareils reliés");
    if (!connected && wasConnected.current) {
      toast.warning(
        code
          ? "Liaison interrompue. Reconnexion automatique…"
          : "Liaison interrompue. Reliez à nouveau les appareils.",
      );
    }
    wasConnected.current = connected;
  }, [connected, code]);

  // Prévient à chaque fichier ou texte reçu.
  const announced = useRef(new Set<string>());
  useEffect(() => {
    for (const it of items) {
      if (it.dir !== "in" || it.status !== "done" || announced.current.has(it.id)) continue;
      announced.current.add(it.id);
      toast.success(it.kind === "text" ? "Texte reçu" : `Reçu : ${it.name.split("/").pop() ?? it.name}`);
      if ("vibrate" in navigator) navigator.vibrate(80);
    }
  });

  // Affiche l'avancement dans le titre de l'onglet.
  useEffect(() => {
    if (!pendingCount) return;
    const previous = document.title;
    document.title = `${pendingCount} transfert${pendingCount > 1 ? "s" : ""} en cours — Fluxo`;
    return () => {
      document.title = previous;
    };
  }, [pendingCount]);

  // Empêche la mise en veille de l'écran pendant un transfert.
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock
      .request("screen")
      .then((l) => (lock = l))
      .catch(() => undefined);
    return () => void lock?.release().catch(() => undefined);
  }, [active]);

  // Avertit avant de quitter la page pendant un transfert.
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);

  const addFiles = useCallback(
    (list: FileList | File[] | null) => {
      const files = list ? Array.from(list) : [];
      if (!files.length || !session) return;
      session.sendFiles(files);
      if (session.state !== "connected") {
        toast.info("Fichiers en attente : ils partiront dès que l'autre appareil sera relié.");
      }
    },
    [session],
  );

  // Coller des fichiers (captures d'écran, etc.) directement dans la page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (files && files.length) {
        e.preventDefault();
        addFiles(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(label);
    } catch {
      toast.error("Copie impossible sur cet appareil");
    }
  };

  const submitText = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || !session) return;
    if (session.sendText(value)) setText("");
    else toast.error("Reliez d'abord l'autre appareil");
  };

  const shown = [...items].reverse().filter((i) => filter === "all" || i.dir === filter);
  const received = items.filter((i) => i.dir === "in" && i.kind === "file" && i.status === "done");
  const finished = items.some((i) => i.status !== "queued" && i.status !== "transferring");
  const totalDone = items
    .filter((i) => i.kind === "file" && i.status === "done")
    .reduce((s, i) => s + i.size, 0);

  const downloadAll = () => {
    received.forEach((it, idx) => setTimeout(() => triggerDownload(it), idx * 350));
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Logo />
          <StatusBadge state={state} />
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-5 px-4 py-6 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        <aside className="space-y-5">
          {connected ? (
            <section className="rounded-2xl border bg-card p-5" data-testid="peer-card">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-primary text-primary-foreground">
                  <Wifi className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Relié à</p>
                  <p className="truncate font-semibold">{session?.peerName ?? "Autre appareil"}</p>
                </div>
              </div>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Liaison</dt>
                  <dd className="text-right">{session?.route ? routeLabel[session.route] : "Directe"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Chiffrement</dt>
                  <dd>De bout en bout</dd>
                </div>
                {code && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Code</dt>
                    <dd className="font-mono tracking-widest">{code}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Transféré</dt>
                  <dd>{formatBytes(totalDone)}</dd>
                </div>
              </dl>
            </section>
          ) : !code ? (
            <OfflinePairing session={session} />
          ) : (
            <section className="rounded-2xl border bg-card p-5 text-center">
              <h1 className="text-xl font-semibold">Reliez votre autre appareil</h1>
              <ol className="mt-3 space-y-2 text-left text-sm text-muted-foreground">
                <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
                  <span className="grid size-5 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                    1
                  </span>
                  <span>
                    Sur l'autre appareil, ouvrez{" "}
                    <strong className="font-semibold text-foreground [overflow-wrap:anywhere]">{host || "Fluxo"}</strong>
                  </span>
                </li>
                <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
                  <span className="grid size-5 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                    2
                  </span>
                  <span>
                    Touchez <strong className="font-semibold text-foreground">Scanner un QR code</strong>{" "}
                    et visez cet écran, ou saisissez le code ci-dessous
                  </span>
                </li>
              </ol>
              <div className="mx-auto mt-5 w-fit rounded-2xl bg-foreground p-3">
                {link ? (
                  <QRCodeSVG
                    value={link}
                    size={184}
                    level="M"
                    bgColor="transparent"
                    fgColor="currentColor"
                    className="text-background"
                  />
                ) : (
                  <div className="size-[184px]" />
                )}
              </div>
              <button
                type="button"
                onClick={() => void copy(code, "Code copié")}
                className="mt-5 inline-flex items-center gap-3 rounded-xl bg-surface px-5 py-3 font-mono text-3xl font-bold tracking-[0.3em] text-primary transition-colors hover:bg-accent"
                aria-label={`Code de session ${code}, copier`}
                data-testid="session-code"
              >
                {code}
              </button>
              <div className="mt-4 flex justify-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => void copy(link, "Lien copié")}>
                  <Link2 className="size-4" />
                  Copier le lien
                </Button>
                {typeof navigator !== "undefined" && "share" in navigator && link && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void navigator.share({ title: "Fluxo", url: link }).catch(() => undefined)
                    }
                  >
                    <Share2 className="size-4" />
                    Partager
                  </Button>
                )}
              </div>
              <div className="mt-5 border-t pt-4">
                <p className="text-sm text-muted-foreground">
                  L'autre appareil affiche déjà un QR code ?
                </p>
                <Button className="mt-2 w-full rounded-full" onClick={() => setScanning(true)}>
                  <ScanLine className="size-4" />
                  Scanner son QR code
                </Button>
              </div>
              <p className="mt-5 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-primary" />
                {state === "connecting" ? "Connexion en cours…" : "En attente de l'autre appareil…"}
              </p>
            </section>
          )}

          <form onSubmit={submitText} className="rounded-2xl border bg-card p-4">
            <label htmlFor="text" className="text-sm font-medium">
              Envoyer un texte ou un lien
            </label>
            <Textarea
              id="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Collez un lien, une note…"
              rows={3}
              className="mt-2 resize-none bg-surface"
            />
            <Button type="submit" size="sm" className="mt-3 w-full" disabled={!connected || !text.trim()}>
              <Send className="size-4" />
              Envoyer le texte
            </Button>
          </form>
        </aside>

        <div className="min-w-0 space-y-5">
          <section
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "rounded-2xl border-2 border-dashed bg-card p-8 text-center transition-colors",
              dragging ? "border-primary bg-accent" : "border-input",
            )}
          >
            <UploadCloud className="mx-auto size-10 text-primary" strokeWidth={1.5} />
            <h2 className="mt-3 text-xl font-semibold">Déposez vos fichiers ici</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Toute taille, tout format. Envoyés tels quels, sans compression.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button onClick={() => fileInput.current?.click()} className="rounded-full">
                <UploadCloud className="size-4" />
                Choisir des fichiers
              </Button>
              <Button
                variant="secondary"
                onClick={() => folderInput.current?.click()}
                className="hidden rounded-full md:inline-flex"
              >
                <FolderUp className="size-4" />
                Dossier
              </Button>
            </div>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="hidden"
              data-testid="file-input"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={folderInput}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </section>

          <section className="rounded-2xl border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
              <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
                <TabsList>
                  <TabsTrigger value="all">Tous</TabsTrigger>
                  <TabsTrigger value="out">Envoyés</TabsTrigger>
                  <TabsTrigger value="in">Reçus</TabsTrigger>
                </TabsList>
              </Tabs>
              <div className="flex gap-2">
                {received.length > 1 && (
                  <Button variant="secondary" size="sm" onClick={downloadAll}>
                    <Download className="size-4" />
                    Tout enregistrer
                  </Button>
                )}
                {finished && (
                  <Button variant="ghost" size="sm" onClick={() => session?.clearFinished()}>
                    <Trash2 className="size-4" />
                    Effacer
                  </Button>
                )}
              </div>
            </div>
            {pendingCount > 0 && (
              <p className="border-b px-4 py-2 text-sm text-muted-foreground" role="status">
                {pendingCount} fichier{pendingCount > 1 ? "s" : ""} en cours ·{" "}
                {formatBytes(pendingBytes)} restants
                {!connected && " · reprise dès la reconnexion"}
              </p>
            )}
            {shown.length === 0 ? (
              <p className="p-10 text-center text-sm text-muted-foreground">
                Aucun transfert pour le moment. Les fichiers envoyés et reçus apparaîtront ici.
              </p>
            ) : (
              <ul className="divide-y">
                {shown.map((it) => (
                  <TransferRow key={it.id} item={it} session={session} onCopy={copy} />
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
      <QrScannerDialog open={scanning} onOpenChange={setScanning} onCode={onScanned} />
    </div>
  );
}

function StatusBadge({ state }: { state: "waiting" | "connecting" | "connected" }) {
  const label =
    state === "connected" ? "Connecté" : state === "connecting" ? "Connexion…" : "En attente";
  return (
    <span
      data-testid="status"
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium",
        state === "connected" ? "border-primary text-primary" : "text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "size-2 rounded-full",
          state === "connected" ? "bg-primary" : "animate-pulse bg-muted-foreground",
        )}
      />
      {label}
    </span>
  );
}

function iconFor(item: TransferItem) {
  if (item.kind === "text") return FileText;
  const m = item.mime;
  if (m.startsWith("image/")) return FileImage;
  if (m.startsWith("video/")) return FileVideo;
  if (m.startsWith("audio/")) return FileAudio;
  if (/zip|rar|7z|tar|gzip/.test(m)) return FileArchive;
  if (m.startsWith("text/") || m.includes("pdf")) return FileText;
  return FileIcon;
}

function triggerDownload(item: TransferItem) {
  if (!item.url) return;
  const a = document.createElement("a");
  a.href = item.url;
  a.download = item.name.split("/").pop() ?? item.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function canShareFile(item: TransferItem): File | null {
  if (!item.blob || typeof navigator === "undefined" || !("canShare" in navigator)) return null;
  if (item.size > 512 * 1024 * 1024) return null;
  const file = new File([item.blob], item.name.split("/").pop() ?? item.name, { type: item.mime });
  return navigator.canShare({ files: [file] }) ? file : null;
}

function TransferRow({
  item,
  session,
  onCopy,
}: {
  item: TransferItem;
  session: PeerSession | null;
  onCopy: (value: string, label: string) => Promise<void>;
}) {
  const Icon = iconFor(item);
  const pct = item.size > 0 ? Math.min(100, (item.transferred / item.size) * 100) : 100;
  const running = item.status === "transferring";
  const isImage = item.dir === "in" && item.url && item.mime.startsWith("image/");
  const remaining = item.speed > 0 ? (item.size - item.transferred) / item.speed : NaN;

  const meta =
    item.status === "queued"
      ? "En attente"
      : running
        ? item.transferred >= item.size
          ? "Vérification…"
          : `${formatBytes(item.transferred)} / ${formatBytes(item.size)} · ${formatBytes(item.speed)}/s · ${formatDuration(remaining)}`
        : item.status === "done"
          ? item.kind === "text"
            ? item.dir === "out"
              ? "Envoyé"
              : "Reçu"
            : `${formatBytes(item.size)} · ${item.dir === "out" ? "Envoyé" : "Reçu"}, identique à l'original`
          : item.status === "cancelled"
            ? "Annulé"
            : (item.error ?? "Échec");

  return (
    <li className="p-4" data-testid="transfer-row" data-status={item.status} data-dir={item.dir}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        {isImage ? (
          <img src={item.url} alt="" className="size-11 shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-surface">
            <Icon className="size-5 text-muted-foreground" />
          </span>
        )}
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-medium">
            {item.dir === "out" ? (
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-label="Envoyé" />
            ) : (
              <ArrowDownLeft className="size-4 shrink-0 text-primary" aria-label="Reçu" />
            )}
            <span className="truncate">{item.kind === "text" ? "Texte" : item.name}</span>
          </p>
          <p
            className={cn(
              "truncate text-xs",
              item.status === "error" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {item.status === "done" && item.kind === "file" && (
              <Check className="mr-1 inline size-3.5 text-primary" />
            )}
            {meta}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {item.kind === "text" && item.text && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Copier le texte"
              onClick={() => void onCopy(item.text ?? "", "Texte copié")}
            >
              <Copy className="size-4" />
            </Button>
          )}
          {item.dir === "in" && item.status === "done" && item.url && (
            <>
              {canShareFile(item) && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Partager ${item.name}`}
                  onClick={() => {
                    const file = canShareFile(item);
                    if (file) void navigator.share({ files: [file] }).catch(() => undefined);
                  }}
                >
                  <Share2 className="size-4" />
                </Button>
              )}
              <Button size="sm" onClick={() => triggerDownload(item)} aria-label={`Enregistrer ${item.name}`}>
                <Download className="size-4" />
                <span className="hidden sm:inline">Enregistrer</span>
              </Button>
            </>
          )}
          {item.dir === "out" && (item.status === "error" || item.status === "cancelled") && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Renvoyer ${item.name}`}
              onClick={() => session?.retry(item.id)}
            >
              <RotateCcw className="size-4" />
            </Button>
          )}
          {item.status === "queued" || running ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Annuler ${item.name}`}
              onClick={() => session?.cancel(item.id)}
            >
              <X className="size-4" />
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Retirer de la liste"
              onClick={() => session?.remove(item.id)}
            >
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
      </div>
      {item.kind === "text" && item.text && (
        <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-surface p-3 text-sm">
          {/^https?:\/\/\S+$/.test(item.text) ? (
            <a href={item.text} target="_blank" rel="noreferrer" className="text-primary underline">
              {item.text}
            </a>
          ) : (
            item.text
          )}
        </p>
      )}
      {(running || item.status === "queued") && <Progress value={pct} className="mt-3 h-1.5" />}
    </li>
  );
}
