"use client";

import { connectRendered } from "@bgunnarsson/binbraco-client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

let shown: (() => void) | undefined;
let rendering = Promise.resolve();

/**
 * Connects the frame to the Visual tab once the page has hydrated, and re-renders it from the server
 * when the draft changes. The server passes a fresh `stamp` on every render, so a new one means the
 * refreshed output has committed, even when it looks the same as before.
 */
export function BinbracoRefresh({ backofficeOrigin, stamp }: { backofficeOrigin: string; stamp: string }) {
  const router = useRouter();

  useEffect(() => {
    // One refresh at a time, so the stamp that settles a render comes from a server render begun after it was asked for.
    connectRendered({
      backofficeOrigin,
      render: (signal) => {
        const render = rendering.then(() => signal.aborted ? undefined : new Promise<void>((resolve) => {
          shown = resolve;
          router.refresh();
        }));
        rendering = render;
        return render;
      },
    });
    // A page connects once, with the origin it first had.
  }, []);

  // Effects run once the whole tree has committed, so the backoffice hears of the render only when the page shows it.
  useEffect(() => {
    shown?.();
    shown = undefined;
  }, [stamp]);

  return null;
}
