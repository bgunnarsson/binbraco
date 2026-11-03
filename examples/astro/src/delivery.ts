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

export const CMS = import.meta.env.CMS_URL;

async function get<T>(path: string): Promise<T> {
  const response = await fetch(new URL(`/umbraco/delivery/api/v2${path}`, CMS));
  if (!response.ok) {
    throw new Error(`${path} failed with ${response.status}`);
  }

  return response.json();
}

export const fetchItem = (path: string) => get<Item>(`/content/item${path}`);

export const fetchItems = (query: string) => get<{ items: Array<Item> }>(`/content?${query}`).then((result) => result.items);
