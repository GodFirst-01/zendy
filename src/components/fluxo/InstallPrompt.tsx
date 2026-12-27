import { useEffect, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { canInstall, promptInstall, subscribeInstall } from "@/lib/pwa";

/** Propose d'installer Fluxo, nécessaire pour l'ouvrir ensuite sans Internet. */
export function InstallPrompt() {
  const available = useSyncExternalStore(subscribeInstall, canInstall, () => false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone)").matches);
  }, []);

  if (installed) {
    return (
      <p className="mt-4 text-sm text-muted-foreground">
        Fluxo est installé : il s'ouvre aussi sans Internet.
      </p>
    );
  }
  return (
    <div className="mt-4 max-w-xl text-sm text-muted-foreground">
      {available ? (
        <Button variant="secondary" size="sm" className="rounded-full" onClick={() => void promptInstall()}>
          <Download className="size-4" />
          Installer Fluxo sur cet appareil
        </Button>
      ) : (
        <p>
          Gratuit, sans compte. Pour l'ouvrir sans Internet, installez Fluxo depuis le menu de votre
          navigateur : « Installer » ou « Sur l'écran d'accueil ».
        </p>
      )}
    </div>
  );
}
