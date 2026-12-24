// Completes the embedded build into a package a host installs (`npm run build:embedded`):
//
//   app/            the built app; the host serves this folder and frames app/embedded.html
//   host/serve.js   what the host's page answers the app with (the package's main module)
//
// and packs it as dist-embedded/wornways-embed.tgz. The version is the release tag's, from
// WORNWAYS_RELEASE as for the site; any other build is 0.0.0.

import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const folder = new URL('../dist-embedded/', import.meta.url);
const version = (process.env.WORNWAYS_RELEASE ?? '').replace(/^v/, '') || '0.0.0';

writeFileSync(
  new URL('package.json', folder),
  JSON.stringify(
    {
      name: '@tkotosz/wornways-embed',
      version,
      description: "Wornways' video editor for use inside another page, on that page's activities",
      license: 'MIT',
      repository: { type: 'git', url: 'git+https://github.com/tkotosz/wornways.git' },
      type: 'module',
      exports: {
        '.': { types: './host/serve.d.ts', default: './host/serve.js' },
        './package.json': './package.json',
      },
      files: ['app', 'host'],
    },
    null,
    2,
  ) + '\n',
);
copyFileSync(new URL('../../../LICENSE', import.meta.url), new URL('LICENSE', folder));
const guide = readFileSync(new URL('../../../docs/embedding.md', import.meta.url), 'utf8');
writeFileSync(
  new URL('README.md', folder),
  guide.replaceAll('](render-', '](https://github.com/tkotosz/wornways/blob/main/docs/render-'),
);

const packed = execFileSync('npm', ['pack', '--json'], {
  cwd: fileURLToPath(folder),
  encoding: 'utf8',
});
const [{ filename }] = Object.values(JSON.parse(packed));
renameSync(new URL(filename, folder), new URL('wornways-embed.tgz', folder));
console.log(`wornways-embed.tgz ${version}`);
