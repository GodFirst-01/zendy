import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Loader2, QrCode, RotateCcw, ScanLine, WifiOff } from "lucide-react";
import { QrScannerDialog } from "@/components/fluxo/QrScannerDialog";
import { Button } from "@/components/ui/button";
import { decodeSignal } from "@/lib/offline-signal";
import type { PeerSession } from "@/lib/transfer";

type Step = "choose" | "offer" | "answer" | "linking";
type Expect = "offer" | "answer";

const parse = (raw: string) => (decodeSignal(raw) ? raw.trim() : null);

/** Liaison sans Internet : chaque appareil scanne le QR code de l'autre. */
export function OfflinePairing({ session }: { session: PeerSession | null }) {
  const [step, setStep] = useState<Step>("choose");
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<Expect | null>(null);

  // Une liaison qui échoue ramène au début.
  const failures = session?.failures ?? 0;
  const seen = useRef(failures);
  useEffect(() => {
    if (failures === seen.current) return;
    seen.current = failures;
    setStep("choose");
    setQr("");
    toast.error("Liaison impossible. Vérifiez que les deux appareils sont sur le même Wi‑Fi.");
  }, [failures]);

  const restart = () => {
    session?.cancelPairing();
    setStep("choose");
    setQr("");
  };

  const showMine = async () => {
    if (!session) return;
    setBusy(true);
    try {
      setQr(await session.createOfferCode());
      setStep("offer");
    } catch {
      toast.error("Préparation de la liaison impossible sur cet appareil");
    } finally {
      setBusy(false);
    }
  };

  const onScanned = async (raw: string) => {
    const expected = scan;
    setScan(null);
    if (!session || !expected) return;
    if (decodeSignal(raw)?.type !== expected) {
      toast.info(
        expected === "offer"
          ? "Ce QR code est une réponse. Scannez celui du premier appareil."
          : "Ce QR code n'est pas la réponse. Scannez celui affiché par le second appareil.",
      );
      return;
    }
    try {
      if (expected === "offer") {
        setBusy(true);
        setQr(await session.acceptOfferCode(raw));
        setStep("answer");
      } else {
        await session.acceptAnswerCode(raw);
        setStep("linking");
      }
    } catch {
      toast.error("QR code illisible. Recommencez la liaison.");
      restart();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border bg-card p-5 text-center" data-testid="offline-pairing">
      <p className="mx-auto inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-medium text-muted-foreground">
        <WifiOff className="size-3.5" />
        Mode hors ligne
      </p>
      <h1 className="mt-3 text-xl font-semibold">Reliez vos appareils sans Internet</h1>

      {step === "choose" && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            Les deux appareils doivent être sur le même Wi‑Fi ou le même partage de connexion, avec
            Fluxo ouvert en mode hors ligne.
          </p>
          <div className="mt-5 grid gap-3">
            <Button
              className="h-auto justify-start gap-3 rounded-2xl p-4 text-left"
              disabled={!session || busy}
              onClick={() => void showMine()}
            >
              {busy ? <Loader2 className="size-7 animate-spin" /> : <QrCode className="size-7" />}
              <span>
                <span className="block font-semibold">Afficher mon QR code</span>
                <span className="block text-sm font-normal opacity-80">Sur le premier appareil</span>
              </span>
            </Button>
            <Button
              variant="secondary"
              className="h-auto justify-start gap-3 rounded-2xl p-4 text-left"
              disabled={!session || busy}
              onClick={() => setScan("offer")}
            >
              <ScanLine className="size-7 text-primary" />
              <span>
                <span className="block font-semibold">Scanner un QR code</span>
                <span className="block text-sm font-normal text-muted-foreground">
                  Sur le second appareil
                </span>
              </span>
            </Button>
          </div>
        </>
      )}

      {(step === "offer" || step === "answer") && (
        <>
          <p className="mt-2 text-sm font-medium text-primary">
            Étape {step === "offer" ? "1" : "2"} sur 2
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {step === "offer"
              ? "Scannez ce QR code avec le second appareil. Il affichera un QR code de réponse."
              : "Montrez ce QR code au premier appareil pour qu'il le scanne."}
          </p>
          <div className="mx-auto mt-4 w-fit rounded-2xl bg-white p-3" data-qr={qr}>
            <QRCodeSVG value={qr} size={232} level="L" data-testid="offline-qr" />
          </div>
          {step === "offer" ? (
            <Button className="mt-5 w-full rounded-full" onClick={() => setScan("answer")}>
              <ScanLine className="size-4" />
              Scanner la réponse
            </Button>
          ) : (
            <p className="mt-5 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-primary" />
              En attente du premier appareil…
            </p>
          )}
        </>
      )}

      {step === "linking" && (
        <p className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" />
          Liaison en cours…
        </p>
      )}

      {step !== "choose" && (
        <Button variant="ghost" size="sm" className="mt-3" onClick={restart}>
          <RotateCcw className="size-4" />
          Recommencer
        </Button>
      )}

      <QrScannerDialog
        open={scan !== null}
        onOpenChange={(open) => {
          if (!open) setScan(null);
        }}
        onCode={(raw) => void onScanned(raw)}
        parse={parse}
        title={scan === "answer" ? "Scanner la réponse" : "Scanner le QR code"}
        description={
          scan === "answer"
            ? "Visez le QR code de réponse affiché par le second appareil."
            : "Visez le QR code affiché par le premier appareil."
        }
      />
    </section>
  );
}
