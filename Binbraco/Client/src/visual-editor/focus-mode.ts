import { findDeep } from "./form-navigation.js";

const STORAGE_PREFIX = "binbraco.visualEditor.hidden";
const TREE_WIDTH_PROPERTY = "--umb-split-panel-start-min-width";

type SplitPanel = HTMLElement & { position: string };

let treePosition: string | undefined;

export type Side = "tree" | "form";

export function loadHidden(side: Side) {
  return localStorage.getItem(`${STORAGE_PREFIX}.${side}`) === "true";
}

export function saveHidden(side: Side, hidden: boolean) {
  localStorage.setItem(`${STORAGE_PREFIX}.${side}`, String(hidden));
}

function findTreePanel() {
  return findDeep(
    document,
    (element) => element.localName === "umb-split-panel" && !!element.querySelector(":scope > umb-section-sidebar"),
  ) as SplitPanel | undefined;
}

/** Collapses the content tree, and later puts it back at the width the user had. */
export function setTreeHidden(hidden: boolean) {
  const panel = findTreePanel();
  const sidebar = panel?.querySelector<HTMLElement>(":scope > umb-section-sidebar");
  if (!panel || !sidebar || hidden === (treePosition !== undefined)) {
    return;
  }

  if (hidden) {
    treePosition = panel.position;
    panel.style.setProperty(TREE_WIDTH_PROPERTY, "0px");
    sidebar.style.display = "none";
    panel.position = "0px";
  } else {
    panel.style.removeProperty(TREE_WIDTH_PROPERTY);
    sidebar.style.removeProperty("display");
    panel.position = treePosition!;
    treePosition = undefined;
  }
}
