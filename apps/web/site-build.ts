// The site's public address, and the files that tell search engines and link previews about
// it. Link previews, robots.txt and the sitemap need full addresses, so the address is kept
// here, in one place.
//
// - index.html: every %SITE_ORIGIN% is replaced with the address (its link preview tags).
// - robots.txt: lets every crawler in and names the sitemap.
// - sitemap.xml: the pages worth finding in a search.
//
// Preview deployments (*.wornways.pages.dev) are served with "X-Robots-Tag: noindex" by
// Cloudflare Pages, and public/_headers adds it for the preview's own address, so only the
// production address is indexed.

import type { Plugin } from 'vite';

export const SITE_ORIGIN = 'https://wornways.tkotosz.dev';

/** The pages listed in the sitemap, as Cloudflare Pages serves them (without .html). */
const PAGES = ['/', '/about', '/privacy'];

export function site(): Plugin {
  return {
    name: 'wornways-site',
    transformIndexHtml(html) {
      return html.replaceAll('%SITE_ORIGIN%', SITE_ORIGIN);
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`,
      });
      const urls = PAGES.map((page) => `  <url><loc>${SITE_ORIGIN}${page}</loc></url>\n`);
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source:
          '<?xml version="1.0" encoding="UTF-8"?>\n' +
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          urls.join('') +
          '</urlset>\n',
      });
    },
  };
}
