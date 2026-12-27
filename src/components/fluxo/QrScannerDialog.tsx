import { useEffect, useRef, useState } from "react";
import { CameraOff, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { extractCode } from "@/lib/format";

type Decoder = (video: HTMLVideoElement) => Promise<string | null>;
type Detector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
type DetectorCtor = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

/** Lecteur natif du navigateur s'il sait lire les QR codes, sinon lecture image par image. */
async function makeDecoder(): Promise<Decoder> {
  const Native = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (Native) {
    try {
      if ((await Native.getSupportedFormats()).includes("qr_code")) {
        const detector = new Native({ formats: ["qr_code"] });
        return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
      }
    } catch {
      // on passe au lecteur de secours
    }
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return async (video) => {
    if (!ctx) return null;
    const scale = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.round(video.videoWidth * scale);
    const h = Math.round(video.videoHeight * scale);
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(video, 0, 0, w, h);
    const image = ctx.getImageData(0, 0, w, h);
    return jsQR(image.data, w, h, { inversionAttempts: "dontInvert" })?.data || null;
  };
}

type Status = "starting" | "scanning" | "denied" | "unavailable";

type Parse = (raw: string) => string | null;

function Scanner({ onCode, parse }: { onCode: (code: string) => void; parse: Parse }) {
  const video = useRef<HTMLVideoElement>(null);
  const handler = useRef(onCode);
  const parser = useRef(parse);
  const [status, setStatus] = useState<Status>("starting");
  const [unknown, setUnknown] = useState(false);

  useEffect(() => {
    handler.current = onCode;
    parser.current = parse;
  }, [onCode, parse]);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;

    const run = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("unavailable");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
          audio: false,
        });
      } catch (e) {
        const name = e instanceof DOMException ? e.name : "";
        setStatus(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "unavailable");
        return;
      }
      const el = video.current;
      if (stopped || !el) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      el.srcObject = stream;
      await el.play().catch(() => undefined);
      const decode = await makeDecoder();
      if (stopped) return;
      setStatus("scanning");

      const tick = async () => {
        if (stopped) return;
        if (el.readyState >= 2 && el.videoWidth > 0) {
          const raw = await decode(el).catch(() => null);
          if (stopped) return;
          if (raw) {
            const code = parser.current(raw);
            if (code) {
              stopped = true;
              handler.current(code);
              return;
            }
            setUnknown(true);
          }
        }
        timer = window.setTimeout(() => void tick(), 150);
      };
      void tick();
    };
    void run();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  if (status === "denied" || status === "unavailable") {
    return (
      <div className="rounded-2xl bg-surface p-6 text-center" data-testid="scanner-error">
        <CameraOff className="mx-auto size-9 text-muted-foreground" strokeWidth={1.5} />
        <p className="mt-3 font-medium">
          {status === "denied" ? "Accès à la caméra refusé" : "Caméra indisponible sur cet appareil"}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {status === "denied"
            ? "Autorisez la caméra dans les réglages du navigateur, puis réessayez."
            : "Fermez cette fenêtre et saisissez plutôt le code à 6 caractères."}
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-2xl bg-surface">
        <video ref={video} muted playsInline className="size-full object-cover" />
        <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-primary" />
        {status === "starting" && (
          <div className="absolute inset-0 grid place-items-center bg-surface">
            <Loader2 className="size-7 animate-spin text-primary" />
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm text-muted-foreground" role="status">
        {unknown
          ? "Ce QR code n'est pas un code Fluxo. Visez celui affiché dans Fluxo."
          : status === "scanning"
            ? "Recherche du QR code…"
            : "Ouverture de la caméra…"}
      </p>
    </div>
  );
}

export function QrScannerDialog({
  open,
  onOpenChange,
  onCode,
  parse = extractCode,
  title = "Scanner le QR code",
  description = "Visez le QR code affiché par Fluxo sur l'autre appareil. La connexion se fait toute seule.",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCode: (code: string) => void;
  /** Reconnaît le contenu attendu ; par défaut, un code de session en ligne. */
  parse?: Parse;
  title?: string;
  description?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {open && <Scanner onCode={onCode} parse={parse} />}
      </DialogContent>
    </Dialog>
  );
}
