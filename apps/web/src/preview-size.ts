// How large the preview is drawn, from how large it shows: the longer side in pixels, one of a
// few steps, so a window being resized draws it again only now and then. The still is drawn
// that large (up to the video's own size); a draft at most `DRAFT_LONG_SIDE`, since a larger
// one takes much longer to make.

/** The sizes a preview is drawn at: its longer side in pixels. */
export const PREVIEW_STEPS = [480, 720, 960, 1280, 1920] as const;

/** A draft's longer side at most, in pixels. */
export const DRAFT_LONG_SIDE = 720;

/**
 * The longer side to draw a preview at, for one shown `shown` pixels long on a screen of
 * `density` device pixels per CSS pixel: the smallest step that covers it, else the largest.
 */
export function previewLongSide(shown: number, density: number): number {
  const needed = shown * density;
  return PREVIEW_STEPS.find((step) => step >= needed) ?? PREVIEW_STEPS[PREVIEW_STEPS.length - 1];
}
