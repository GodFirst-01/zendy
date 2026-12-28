/**
 * Installation et fonctionnement hors ligne. Seul ce module enregistre le service worker,
 * et jamais en développement ni dans un aperçu Lovable.
 */
const SW_URL = "/sw.js";
const OFFLINE_PAGES = ["/", "/hors-ligne"];

function refused(): boolean {
  if (!import.meta.env.PROD) return true;
  if (window.self !== window.top) return true;
  if (new URLSearchParams(window.location.search).get("sw") === "off") return true;
  const host = window.location.hostname.toLowerCase();
  const label = host.split(".")[0] ?? "";
  const lovableHost = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"].some((d) =>
    host.endsWith(d),
  );
  if (lovableHost && /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label)) return true;
  if (lovableHost && /^project--.+-dev$/.test(label)) return true;
  for (const d of ["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"]) {
    if (host === d || host.endsWith(`.${d}`)) return true;
  }
  return false;
}

export async function setupOffline(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    if (refused()) {
      for (const reg of await navigator.serviceWorker.getRegistrations()) {
        const url = reg.active?.scriptURL ?? reg.waiting?.scriptURL ?? reg.installing?.scriptURL;
        if (url && new URL(url).pathname === SW_URL) await reg.unregister();
      }
      return;
    }
    const registration = await navigator.serviceWorker.register(SW_URL);
    await navigator.serviceWorker.ready;
    // Garde les pages utiles en réserve pour une ouverture sans Internet.
    const cache = await caches.open(`workbox-runtime-${registration.scope}`);
    for (const path of new Set([...OFFLINE_PAGES, window.location.pathname])) {
      if (!(await cache.match(path))) await cache.add(path).catch(() => undefined);
    }
  } catch {
    /* le mode hors ligne reste facultatif */
  }
}

// ---------- Invite d'installation ----------

interface InstallEvent extends Event {
  prompt(): Promise<void>;
}

let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    emit();
  });
}

export const canInstall = () => deferred !== null;

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  deferred = null;
  emit();
  await event.prompt().catch(() => undefined);
}
