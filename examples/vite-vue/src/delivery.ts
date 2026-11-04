import { shallowRef, watch, type WatchSource } from "vue";

/** A content item in the Delivery API's shape. The editor's draft carries `binbraco: true`. */
export type Item<P = Record<string, unknown>> = {
  id: string;
  contentType: string;
  name: string;
  route: { path: string };
  properties: P;
};

export type Media = Array<{ url: string }> | null;
export type BlockList = { items: Array<{ content: Item }> } | null;

const API = "/umbraco/delivery/api/v2";

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${API}${path}`, { signal });
  if (!response.ok) {
    throw new Error(`${path} failed with ${response.status}`);
  }

  return response.json();
}

export const fetchItem = (path: string, signal: AbortSignal) => get<Item>(`/content/item${path}`, signal);

export const fetchItems = (query: string, signal: AbortSignal) =>
  get<{ items: Array<Item> }>(`/content?${query}`, signal).then((result) => result.items);

/** Published content the page shows around the document, such as navigation, which the editor never overlays. */
export function usePublished<T>(load: (signal: AbortSignal) => Promise<T>, deps: Array<WatchSource> = []) {
  const content = shallowRef<T>();

  watch(deps, (_, __, onCleanup) => {
    const abort = new AbortController();
    onCleanup(() => abort.abort());
    load(abort.signal).then((result) => (content.value = result), () => {});
  }, { immediate: true });

  return content;
}
