// The parts of the embedded build (`npm run build:embedded`) that differ from the site's:
// of public/ it takes only what the editor itself uses. The site's pages, the demo and the
// files for the site's host, for search engines and for installing the app stay out.

import { rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** What public/ has that the editor uses. */
const USED = new Set(['fonts', 'icons']);

export function embedded(): Plugin {
  let outDir = '';
  let publicDir = '';
  return {
    name: 'wornways-embedded',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
      publicDir = config.publicDir;
    },
    // Vite copies public/ whole before it writes the bundle.
    writeBundle() {
      for (const name of readdirSync(publicDir))
        if (!USED.has(name)) rmSync(join(outDir, name), { recursive: true, force: true });
    },
  };
}
