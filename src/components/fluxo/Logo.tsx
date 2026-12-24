import { ArrowLeftRight } from "lucide-react";
import { Link } from "@tanstack/react-router";

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label="Fluxo, accueil">
      <span className="grid size-9 place-items-center rounded-xl bg-gradient-primary text-primary-foreground shadow-glow">
        <ArrowLeftRight className="size-5" strokeWidth={2.5} />
      </span>
      <span className="font-display text-xl font-semibold tracking-tight">Fluxo</span>
    </Link>
  );
}
