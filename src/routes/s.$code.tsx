import { createFileRoute, redirect } from "@tanstack/react-router";
import { SessionView } from "@/components/fluxo/SessionView";
import { isValidCode, normalizeCode } from "@/lib/format";

export const Route = createFileRoute("/s/$code")({
  beforeLoad: ({ params }) => {
    const code = normalizeCode(params.code);
    if (!isValidCode(code)) throw redirect({ to: "/" });
    if (code !== params.code) throw redirect({ to: "/s/$code", params: { code } });
  },
  head: () => ({
    meta: [
      { title: "Session de transfert — Fluxo" },
      { name: "description", content: "Session de transfert Fluxo entre deux appareils." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Session de transfert — Fluxo" },
      { property: "og:description", content: "Rejoignez cette session pour échanger des fichiers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SessionPage,
});

function SessionPage() {
  const { code } = Route.useParams();
  return <SessionView code={code} />;
}
