export async function fetchPage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Preview request failed with ${response.status}`);
  }

  return new DOMParser().parseFromString(await response.text(), "text/html");
}
