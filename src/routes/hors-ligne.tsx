import { createFileRoute } from "@tanstack/react-router";
import { SessionView } from "@/components/fluxo/SessionView";

export const Route = createFileRoute("/hors-ligne")({
  head: () => ({
    meta: [
      { title: "Mode hors ligne — Fluxo" },
      {
        name: "description",
        content:
          "Transférez des fichiers sans Internet entre deux appareils du même Wi‑Fi : liaison par double scan de QR codes.",
      },
      { property: "og:title", content: "Mode hors ligne — Fluxo" },
      {
        property: "og:description",
        content: "Transfert de fichiers sans Internet, entre deux appareils du même réseau.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <SessionView code={null} />,
});
