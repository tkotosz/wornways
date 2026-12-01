// Draws the picture a shared link to the site shows (public/social/preview.jpg, named in
// index.html's link preview tags): the last frame of a landscape replay of the demo's
// activities, 1200x630 as link previews expect. Run it from the repository's root after a
// change to the demo or to how videos look:
//
//   npm run preview-image
//
// It renders with the CLI, so it needs ffmpeg on the PATH, and the map tiles from the
// network. The CLI's library is a temporary folder, so the real one is never touched.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEMO = fileURLToPath(new URL('../public/demo/mallorca.zip', import.meta.url));
const IMAGE = fileURLToPath(new URL('../public/social/preview.jpg', import.meta.url));
const CLI = fileURLToPath(new URL('../../cli/src/main.ts', import.meta.url));

const temp = mkdtempSync(join(tmpdir(), 'wornways-preview-'));
try {
  const video = join(temp, 'preview.mp4');
  execFileSync(
    process.execPath,
    [
      '--conditions=source',
      '--import',
      'tsx',
      CLI,
      'render',
      DEMO,
      '--preset',
      'all-at-once',
      '--size',
      '1200x630',
      '--duration',
      '6',
      '--no-end-card',
      '--widgets',
      'text:"Your activities as one glowing heatmap video"@50,10,110;' +
        'distance@22,84;moving:h@50,84;climb@78,84',
      '--out',
      video,
    ],
    { stdio: 'inherit', env: { ...process.env, WORNWAYS_HOME: join(temp, 'home') } },
  );
  // The last frame: every route drawn, the values at their totals.
  execFileSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-sseof', '-0.1', '-i', video, '-frames:v', '1', '-q:v', '3', IMAGE],
    { stdio: 'inherit' },
  );
  console.log(`Wrote ${IMAGE}`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
