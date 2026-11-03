import { connect, isPreview, type PreviewOptions } from "@bgunnarsson/binbraco-client";
import { createContext, useContext, useEffect, useRef, useState, type DependencyList, type ReactNode } from "react";

export { bbBlock, bbField } from "@bgunnarsson/binbraco-client";

export type BinbracoContent<T> = { preview: boolean; content?: T; error?: unknown };

const PreviewContext = createContext<BinbracoContent<unknown>>({ preview: false });

/**
 * Connects the page to the Visual tab when it was loaded there with a ticket, and holds the draft.
 * It connects from an effect, so nothing is added to the page before React has hydrated it.
 */
export function BinbracoPreview({ children, ...options }: PreviewOptions & { children: ReactNode }) {
  const [state, setState] = useState<BinbracoContent<unknown>>(() => ({ preview: isPreview() }));
  const shown = useRef<Array<() => void>>([]);

  useEffect(() => {
    const preview = connect(options);
    if (!preview) {
      return;
    }

    preview.ready.catch((error: unknown) => setState({ preview: true, error }));
    return preview.onContentUpdated((content) => new Promise<void>((resolve) => {
      shown.current.push(resolve);
      setState({ preview: true, content });
    }));
    // A page connects once, with the options it first had.
  }, []);

  // Effects run once the whole tree has committed, so the backoffice hears of the render only when the page shows it.
  useEffect(() => {
    for (const resolve of shown.current.splice(0)) {
      resolve();
    }
  }, [state]);

  return <PreviewContext.Provider value={state}>{children}</PreviewContext.Provider>;
}

/**
 * The page's content: the editor's draft in the Visual tab, otherwise what `load` returns, loaded
 * again when `deps` change. In preview, `load` is never called, whatever path the frame is on.
 */
export function useBinbracoContent<T>(load: (signal: AbortSignal) => Promise<T>, deps: DependencyList): BinbracoContent<T> {
  const preview = useContext(PreviewContext) as BinbracoContent<T>;
  const [published, setPublished] = useState<BinbracoContent<T>>({ preview: false });

  useEffect(() => {
    if (preview.preview) {
      return;
    }

    const abort = new AbortController();
    const settle = (result: BinbracoContent<T>) => {
      if (!abort.signal.aborted) {
        setPublished(result);
      }
    };
    load(abort.signal).then(
      (content) => settle({ preview: false, content }),
      (error: unknown) => settle({ preview: false, error }),
    );
    return () => abort.abort();
  }, [preview.preview, ...deps]);

  return preview.preview ? preview : published;
}
