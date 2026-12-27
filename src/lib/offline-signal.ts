/**
 * Liaison hors ligne : la description WebRTC d'un appareil est réduite à l'essentiel
 * pour tenir dans un QR code lisible, puis reconstruite sur l'autre appareil.
 */
const PREFIX = "FLX1";
const MAX_CANDIDATES = 6;

export interface Signal {
  type: "offer" | "answer";
  sdp: string;
}

export function encodeSignal(desc: { type: string; sdp?: string }): string {
  const sdp = (desc.sdp ?? "").replace(/\r/g, "");
  const get = (re: RegExp) => re.exec(sdp)?.[1]?.trim() ?? "";
  const candidates = [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)]
    .slice(0, MAX_CANDIDATES)
    .map((m) => `${m[1] ?? ""} ${m[2] ?? ""}`);
  return [
    PREFIX,
    desc.type === "offer" ? "o" : "a",
    get(/^a=ice-ufrag:(.+)$/m),
    get(/^a=ice-pwd:(.+)$/m),
    get(/^a=fingerprint:sha-256 (.+)$/im).replace(/:/g, ""),
    get(/^a=setup:(.+)$/m),
    get(/^a=max-message-size:(\d+)$/m) || "65536",
    candidates.join(","),
  ].join("|");
}

export function decodeSignal(text: string): Signal | null {
  const p = text.trim().split("|");
  if (p.length !== 8 || p[0] !== PREFIX) return null;
  const kind = p[1] ?? "";
  const ufrag = p[2] ?? "";
  const pwd = p[3] ?? "";
  const fp = p[4] ?? "";
  const setup = p[5] ?? "";
  const max = p[6] ?? "";
  if (kind !== "o" && kind !== "a") return null;
  if (!ufrag || !pwd || !/^[0-9a-f]{64}$/i.test(fp)) return null;
  if (!/^(actpass|active|passive)$/.test(setup) || !/^\d+$/.test(max)) return null;
  const candidates: string[] = [];
  for (const [i, c] of (p[7] ?? "").split(",").filter(Boolean).entries()) {
    const m = /^(\S+) (\d+)$/.exec(c);
    if (!m) return null;
    candidates.push(
      `a=candidate:${i + 1} 1 udp ${2122260223 - i} ${m[1] ?? ""} ${m[2] ?? ""} typ host generation 0`,
    );
  }
  const fingerprint = (fp.match(/../g) ?? []).join(":").toUpperCase();
  const lines = [
    "v=0",
    "o=- 4611731400430051336 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    ...candidates,
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    `a=fingerprint:sha-256 ${fingerprint}`,
    `a=setup:${setup}`,
    "a=mid:0",
    "a=sctp-port:5000",
    `a=max-message-size:${max}`,
  ];
  return { type: kind === "o" ? "offer" : "answer", sdp: `${lines.join("\r\n")}\r\n` };
}
