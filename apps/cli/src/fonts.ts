import { fileURLToPath } from 'node:url';
import { GlobalFonts } from '@napi-rs/canvas';

/** The Inter font the CLI ships, the same file the web app draws its videos with. */
const INTER = fileURLToPath(new URL('../fonts/InterVariable.woff2', import.meta.url));

/**
 * Makes the shipped Inter the font the video's text is drawn with. Without it the text falls
 * back to the machine's fonts, and a machine without any (a slim container) draws none at all.
 */
export function registerFonts(): void {
  if (GlobalFonts.registerFromPath(INTER, 'Inter') === null)
    throw new Error(`could not load the font ${INTER}`);
}
