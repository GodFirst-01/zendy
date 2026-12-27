import { useEffect, useReducer, useRef } from "react";
import { detectDeviceName } from "@/lib/format";
import { PeerSession } from "@/lib/transfer";

export function usePeerSession(code: string | null) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const ref = useRef<PeerSession | null>(null);

  useEffect(() => {
    const session = new PeerSession(code, detectDeviceName(navigator.userAgent), bump);
    ref.current = session;
    session.start();
    bump();
    const bye = () => session.destroy();
    window.addEventListener("pagehide", bye);
    return () => {
      window.removeEventListener("pagehide", bye);
      session.destroy();
      ref.current = null;
    };
  }, [code]);

  return ref.current;
}
