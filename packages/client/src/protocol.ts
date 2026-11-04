import type { MediaField } from "./media-fields.js";
import type { PageChange } from "./page-changes.js";
import type { PageIssue } from "./page-check.js";

/**
 * The query parameter a frame URL carries the preview in: a headless page's single-use ticket, or a
 * Razor page's session.
 */
export const PREVIEW_PARAMETER = "binbraco-preview";

/** Raised only when a message changes shape or meaning. `docs/frontend-protocol.md` describes this version. */
export const PROTOCOL_VERSION = 1;

/**
 * What a page can do beyond the basics every page has. Rich text needs the backoffice to reach the
 * page's DOM, dictionary items are only marked by Razor, and Changes compares fetched HTML. A page
 * with "reload" renders by reloading, so its next `hello` stands for `rendered`.
 */
export type Capability = "rich-text" | "dictionary" | "changes" | "reload";

export type FrameTarget = { blockKey?: string; alias?: string };
export type FieldValue = { blockKey?: string; alias: string; value: string };
export type BlockAction = "list" | "up" | "down" | "duplicate" | "add-above" | "add-below" | "remove";
export type DropPosition = "before" | "after";

/** What can be edited on the page, pushed on every value change so the page can answer clicks itself. */
export type EditorState = {
  /** Plain text values, on the document and in its blocks. */
  texts: Array<FieldValue>;
  /** Rich text markup that may be edited in place. Empty unless the page has "rich-text". */
  markup: Array<FieldValue>;
  /** Blocks the toolbar may act on. */
  blocks: Array<string>;
  /** Picked images and the paths they are served from, for finding them on the page. */
  media: Array<MediaField>;
};

/** From the page to the backoffice. */
export type PageMessage =
  | { type: "hello"; capabilities: Array<Capability> }
  | { type: "select"; target: FrameTarget }
  | { type: "dictionary"; key: string }
  /** A field on another document, such as a settings node, which the backoffice opens. */
  | { type: "document"; documentKey: string; alias: string }
  | { type: "rich-text"; target: FrameTarget; elementId: string }
  | { type: "outside-click" }
  | { type: "text-input"; target: FrameTarget; text: string }
  | { type: "text-edit-end" }
  | { type: "block-action"; action: BlockAction; blockKey: string }
  /** A block dragged by its handle and dropped beside another. Only a drop in the same list moves it. */
  | { type: "block-move"; blockKey: string; targetKey: string; position: DropPosition }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "rendered"; seq: number; ok: boolean }
  /** `changes` is null when the published page could not be fetched. */
  | { type: "inspected"; issues: Array<PageIssue>; changes: Array<PageChange> | null };

/** From the backoffice to the page. */
export type BackofficeMessage =
  | { type: "connected"; state: EditorState }
  | { type: "state"; state: EditorState }
  | { type: "render"; seq: number; url: string }
  | { type: "inspect"; publishedUrl: string | null }
  | { type: "show"; elementId: string }
  /** The fields and blocks the document's validation has messages for, all of them each time. */
  | { type: "invalid"; targets: Array<FrameTarget> };

/** Every message carries the version it was written for, so a mismatch is seen rather than misread. */
export type Envelope<T> = T & { binbraco: number };

export function envelope<T extends PageMessage | BackofficeMessage>(message: T): Envelope<T> {
  return { ...message, binbraco: PROTOCOL_VERSION };
}

/**
 * The data of a message from the expected window and origin, or undefined. Both are checked: the
 * origin alone would let another frame of the same site talk, and the source alone a navigated one.
 */
export function receive<T>(event: MessageEvent, source: unknown, origin: string): Envelope<T> | undefined {
  const data = event.data as Partial<Envelope<{ type: unknown }>> | null;
  if (event.source !== source || event.origin !== origin || typeof data?.binbraco !== "number" || typeof data.type !== "string") {
    return undefined;
  }

  return data as Envelope<T>;
}
