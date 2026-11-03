import { getDraft } from "@bgunnarsson/binbraco-react/next";
import { cache } from "react";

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

export const CMS = process.env.CMS_URL!;

const API = `${CMS}/umbraco/delivery/api/v2`;

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${API}${path}`);
  if (!response.ok) {
    throw new Error(`${path} failed with ${response.status}`);
  }

  return response.json();
}

export const fetchItem = cache((path: string) => get<Item>(`/content/item${path}`));

export const fetchItems = cache((query: string) => get<{ items: Array<Item> }>(`/content?${query}`).then((result) => result.items));

export type Loaded = { page?: Item; error?: string };

/**
 * The page at `path`: in the Visual tab the draft, which is the session's document whatever the
 * path, and published content otherwise. Cached per request, so metadata and the page read it once.
 */
export const loadPage = cache(async (path: string): Promise<Loaded> => {
  let draft: Item | undefined;
  try {
    draft = await getDraft<Item>(CMS);
  } catch {
    return { error: "This preview has expired" };
  }

  try {
    return { page: draft ?? await fetchItem(path) };
  } catch {
    return { error: "Page not found" };
  }
});
