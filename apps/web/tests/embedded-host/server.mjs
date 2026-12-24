// A stand-in for a page that has Wornways inside it, for the browser tests: the embedded build
// below a path of its own, the host's module, and a made-up training log around them.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const port = Number(process.argv[2]);
const build = new URL('../../dist-embedded/', import.meta.url);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function fileFor(path) {
  if (path === '/' || path === '/log') return new URL('log.html', import.meta.url);
  if (path.startsWith('/tools/video/')) return new URL(`app/${path.slice(13)}`, build);
  if (path.startsWith('/host/')) return new URL(path.slice(1), build);
  return null;
}

createServer(async (request, response) => {
  const file = fileFor(new URL(request.url, 'http://host').pathname);
  try {
    if (!file || file.pathname.includes('..')) throw new Error('not found');
    const data = await readFile(file);
    response.writeHead(200, {
      'Content-Type': TYPES[extname(file.pathname)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port);
