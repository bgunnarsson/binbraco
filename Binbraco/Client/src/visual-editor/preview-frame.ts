const TOOLBAR_GAP = 8;

type Box = { top: number; bottom: number; left: number; right: number };

/**
 * Where a toolbar outside the frame goes to sit above something in it, or below when there is no room
 * above. `target` is relative to the frame, as an element in it reports; the result shares `frame`'s origin.
 */
export function placeToolbar(target: Box, frame: Box, toolbar: { width: number; height: number }) {
  const above = frame.top + target.top - toolbar.height - TOOLBAR_GAP;
  const below = frame.top + target.bottom + TOOLBAR_GAP;
  const lowest = frame.bottom - toolbar.height - TOOLBAR_GAP;
  const top = above >= frame.top + TOOLBAR_GAP ? above : Math.min(below, lowest);
  const left = Math.min(frame.left + target.left, frame.right - toolbar.width - TOOLBAR_GAP);

  return { top: Math.max(top, frame.top + TOOLBAR_GAP), left: Math.max(left, frame.left + TOOLBAR_GAP) };
}
