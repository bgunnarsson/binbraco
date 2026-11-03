import type { FrameTarget } from "@bgunnarsson/binbraco-client";

const FILTER = /\[\?\(([^\]]*)\)\]/g;
const CONDITION = /@\.(alias|key|culture) == (?:'([^']*)'|null)/g;

/**
 * Where on the page a validation message belongs, from its JSON path: the innermost block named in
 * it and the field after that, or the document's field. A message for another language is not this
 * editor's to show.
 */
export function validationTarget(path: string, culture: string | null): FrameTarget | undefined {
  let blockKey: string | undefined;
  let alias: string | undefined;

  for (const [, filter] of path.matchAll(FILTER)) {
    const conditions = new Map([...filter.matchAll(CONDITION)].map(([, name, value]) => [name, value ?? null]));
    if (conditions.has("culture") && conditions.get("culture") !== null && conditions.get("culture") !== culture) {
      return undefined;
    }

    if (conditions.has("key")) {
      blockKey = conditions.get("key")!;
      alias = undefined;
    } else if (conditions.has("alias")) {
      alias = conditions.get("alias")!;
    }
  }

  return blockKey || alias ? { blockKey, alias } : undefined;
}

export function validationTargets(paths: ReadonlyArray<string>, culture: string | null) {
  const targets = new Map<string, FrameTarget>();
  for (const path of paths) {
    const target = validationTarget(path, culture);
    if (target) {
      targets.set(`${target.blockKey}/${target.alias}`, target);
    }
  }

  return [...targets.values()];
}
