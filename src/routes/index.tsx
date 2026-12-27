import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  FolderUp,
  Gauge,
  Laptop,
  Lock,
  MessageSquareText,
  QrCode,
  ScanLine,
  ServerOff,
  Smartphone,
  Sparkles,
  WifiOff,
  Infinity as InfinityIcon,
} from "lucide-react";
import { InstallPrompt } from "@/components/fluxo/InstallPrompt";
import { Logo } from "@/components/fluxo/Logo";
import { QrScannerDialog } from "@/components/fluxo/QrScannerDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CODE_LENGTH, isValidCode, makeCode, normalizeCode } from "@/lib/format";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Fluxo — Transfert de fichiers entre ordinateur et mobile" },
      {
        name: "description",
        content:
          "Envoyez photos, vidéos et dossiers volumineux entre ordinateur et mobile. Connexion par QR code, transfert direct, qualité d'origine.",
      },
      { property: "og:title", content: "Fluxo — Transfert de fichiers entre ordinateur et mobile" },
      {
        property: "og:description",
        content:
          "Connexion par QR code, transfert direct entre vos appareils, fichiers identiques à l'original.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const features = [
  {
    icon: Sparkles,
    title: "Qualité d'origine",
    text: "Aucune compression ni conversion : le fichier reçu est identique à l'original, octet par octet.",
  },
  {
    icon: InfinityIcon,
    title: "Fichiers volumineux",
    text: "Vidéos 4K, archives, dossiers complets : Fluxo n'impose aucune limite de taille.",
  },
  {
    icon: QrCode,
    title: "Connexion en 5 secondes",
    text: "Scannez le QR code ou saisissez un code à 6 caractères. Sans compte ni installation.",
  },
  {
    icon: ServerOff,
    title: "Direct entre appareils",
    text: "Vos fichiers passent d'un appareil à l'autre sans être stockés sur un serveur.",
  },
  {
    icon: Lock,
    title: "Liaison chiffrée",
    text: "La connexion entre vos deux appareils est chiffrée de bout en bout.",
  },
  {
    icon: Gauge,
    title: "Suivi en temps réel",
    text: "Progression, débit et temps restant pour chaque fichier, avec annulation et reprise.",
  },
  {
    icon: FolderUp,
    title: "Envoi par lots",
    text: "Glissez plusieurs fichiers ou un dossier entier : ils partent les uns après les autres.",
  },
  {
    icon: WifiOff,
    title: "Mode hors ligne",
    text: "Une fois Fluxo installé, reliez deux appareils du même Wi‑Fi sans aucun accès à Internet.",
  },
  {
    icon: MessageSquareText,
    title: "Textes et liens",
    text: "Passez un lien, une note ou un mot de passe d'un écran à l'autre en un geste.",
  },
];

const steps = [
  { n: "01", title: "Ouvrez Fluxo", text: "Sur vos deux appareils, ordinateur et téléphone." },
  {
    n: "02",
    title: "Reliez-les",
    text: "Affichez le QR code sur l'un, scannez-le avec l'autre. Ou saisissez le code.",
  },
  { n: "03", title: "Envoyez", text: "Déposez vos fichiers : ils arrivent dans les deux sens." },
];

function Index() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const valid = isValidCode(code);

  const start = () => void navigate({ to: "/s/$code", params: { code: makeCode() } });
  const join = (e: FormEvent) => {
    e.preventDefault();
    if (valid) void navigate({ to: "/s/$code", params: { code } });
  };
  const onCodeChange = (value: string) => {
    const next = normalizeCode(value);
    setCode(next);
    // Le code complet suffit : inutile d'appuyer sur un bouton.
    if (isValidCode(next)) void navigate({ to: "/s/$code", params: { code: next } });
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[640px] bg-grid [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <Button onClick={start} size="sm" className="rounded-full">
          Démarrer
        </Button>
      </header>

      <main className="relative">
        <section className="mx-auto grid max-w-6xl gap-12 px-5 pb-20 pt-2 sm:pt-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:pt-20">
          <div>
            <p className="hidden items-center gap-2 rounded-full border sm:inline-flex bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
              <span className="size-1.5 rounded-full bg-primary" />
              Ordinateur ↔ mobile, dans les deux sens
            </p>
            <h1 className="text-3xl font-semibold leading-[1.1] sm:mt-6 sm:text-6xl sm:leading-[1.05]">
              Vos gros fichiers, d'un écran à l'autre,{" "}
              <span className="text-gradient-primary">sans rien perdre.</span>
            </h1>
            <p className="mt-6 hidden max-w-xl text-lg text-muted-foreground sm:block">
              Fluxo relie votre ordinateur et votre téléphone en quelques secondes et transfère
              photos, vidéos et dossiers en qualité d'origine, directement entre vos appareils.
            </p>

            <div className="mt-5 max-w-xl rounded-3xl border bg-card p-4 shadow-glow sm:mt-8 sm:p-5">
              <h2 className="text-base font-semibold">Reliez vos deux appareils</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={start}
                  className="flex items-center gap-3 rounded-2xl bg-primary p-4 text-left text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <QrCode className="size-8 shrink-0" strokeWidth={1.75} />
                  <span className="min-w-0">
                    <span className="block font-semibold">Afficher un QR code</span>
                    <span className="block text-sm opacity-80">Sur le premier appareil</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setScanning(true)}
                  className="order-first flex items-center gap-3 rounded-2xl bg-secondary p-4 sm:order-none text-left text-secondary-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <ScanLine className="size-8 shrink-0 text-primary" strokeWidth={1.75} />
                  <span className="min-w-0">
                    <span className="block font-semibold">Scanner un QR code</span>
                    <span className="block text-sm text-muted-foreground">
                      Sur le deuxième appareil
                    </span>
                  </span>
                </button>
              </div>
              <form onSubmit={join} className="mt-4 border-t pt-4">
                <label htmlFor="join-code" className="text-sm text-muted-foreground">
                  Ou saisissez le code affiché sur l'autre appareil
                </label>
                <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <Input
                    id="join-code"
                    placeholder="Code"
                    value={code}
                    onChange={(e) => onCodeChange(e.target.value)}
                    maxLength={CODE_LENGTH + 2}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    className="h-12 rounded-full bg-surface px-5 text-center font-mono text-base uppercase tracking-[0.25em] placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    size="lg"
                    disabled={!valid}
                    className="h-12 rounded-full px-6"
                  >
                    Rejoindre
                  </Button>
                </div>
              </form>
              <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t pt-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Pas d'Internet ?</p>
                  <p className="text-sm text-muted-foreground">
                    Même Wi‑Fi ou partage de connexion, liaison en deux scans.
                  </p>
                </div>
                <Button asChild variant="secondary" className="rounded-full">
                  <Link to="/hors-ligne">
                    <WifiOff className="size-4" />
                    Mode hors ligne
                  </Link>
                </Button>
              </div>
            </div>
            <InstallPrompt />
          </div>

          <div aria-hidden className="relative mx-auto hidden w-full max-w-md lg:block">
            <div className="rounded-3xl border bg-card p-6 shadow-glow">
              <div className="flex items-center justify-between gap-4">
                <div className="grid size-24 place-items-center rounded-2xl bg-surface">
                  <Laptop className="size-11 text-foreground" strokeWidth={1.5} />
                </div>
                <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div className="absolute inset-y-0 w-1/3 rounded-full bg-gradient-primary animate-beam" />
                </div>
                <div className="grid size-24 place-items-center rounded-2xl bg-surface">
                  <Smartphone className="size-11 text-foreground" strokeWidth={1.5} />
                </div>
              </div>
              <div className="mt-6 space-y-3">
                {[
                  ["Tournage_final_4K.mov", "18,4 Go", "w-full"],
                  ["Photos_RAW_mariage.zip", "6,2 Go", "w-3/4"],
                  ["Présentation_client.pdf", "84 Mo", "w-1/3"],
                ].map(([name, size, w]) => (
                  <div key={name} className="rounded-xl bg-surface p-3">
                    <div className="flex justify-between text-sm">
                      <span className="truncate font-medium">{name}</span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">{size}</span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-muted">
                      <div className={`h-full rounded-full bg-gradient-primary ${w}`} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="border-y bg-surface">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-14 sm:grid-cols-3">
            {steps.map((s) => (
              <div key={s.n}>
                <p className="font-mono text-sm text-primary">{s.n}</p>
                <h3 className="mt-2 text-xl font-semibold">{s.title}</h3>
                <p className="mt-1 text-muted-foreground">{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="max-w-2xl text-3xl font-semibold sm:text-4xl">
            Tout ce qu'il faut pour un transfert professionnel.
          </h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <div key={f.title} className="rounded-2xl border bg-card p-5">
                <f.icon className="size-6 text-primary" />
                <h3 className="mt-4 text-lg font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
          <div className="mt-14 flex flex-col items-start justify-between gap-5 rounded-3xl border bg-card p-8 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-2xl font-semibold">Prêt à envoyer votre premier fichier ?</h2>
              <p className="mt-1 text-muted-foreground">
                Ouvrez Fluxo sur vos deux appareils, c'est tout.
              </p>
            </div>
            <Button onClick={start} size="lg" className="h-12 rounded-full px-7">
              Afficher un QR code
              <ArrowRight className="size-5" />
            </Button>
          </div>
        </section>
      </main>

      <QrScannerDialog
        open={scanning}
        onOpenChange={setScanning}
        onCode={(scanned) => void navigate({ to: "/s/$code", params: { code: scanned } })}
      />

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} Fluxo</span>
          <span>Transfert direct, qualité d'origine.</span>
        </div>
      </footer>
    </div>
  );
}
