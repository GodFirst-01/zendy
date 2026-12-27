import { describe, expect, it } from "vitest";
import { decodeSignal, encodeSignal } from "@/lib/offline-signal";

const FP = Array.from({ length: 32 }, (_, i) => (i + 16).toString(16).toUpperCase()).join(":");
const sdp = [
  "v=0",
  "o=- 123 2 IN IP4 127.0.0.1",
  "s=-",
  "t=0 0",
  "a=group:BUNDLE 0",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  "c=IN IP4 0.0.0.0",
  "a=candidate:1 1 udp 2113937151 192.168.1.20 54321 typ host generation 0",
  "a=candidate:2 1 tcp 1518280447 192.168.1.20 9 typ host tcptype active",
  "a=ice-ufrag:AbCd",
  "a=ice-pwd:abcdefghijklmnopqrstuvwx",
  `a=fingerprint:sha-256 ${FP}`,
  "a=setup:actpass",
  "a=mid:0",
  "a=sctp-port:5000",
  "a=max-message-size:262144",
  "",
].join("\r\n");

describe("QR code de liaison hors ligne", () => {
  it("restitue les informations de liaison après un aller-retour", () => {
    const code = encodeSignal({ type: "offer", sdp });
    expect(code.length).toBeLessThan(300);
    const back = decodeSignal(code);
    expect(back?.type).toBe("offer");
    expect(back?.sdp).toContain("a=ice-ufrag:AbCd\r\n");
    expect(back?.sdp).toContain("a=ice-pwd:abcdefghijklmnopqrstuvwx\r\n");
    expect(back?.sdp).toContain(`a=fingerprint:sha-256 ${FP}\r\n`);
    expect(back?.sdp).toContain(" 192.168.1.20 54321 typ host");
    expect(back?.sdp).toContain("a=max-message-size:262144\r\n");
    expect(back?.sdp).not.toContain("tcp");
  });

  it("refuse un QR code qui n'est pas une liaison Fluxo", () => {
    expect(decodeSignal("https://zendy.lovable.app/s/ABC234")).toBeNull();
    expect(decodeSignal("FLX1|o|x|y|zz|actpass|1|")).toBeNull();
  });
});
