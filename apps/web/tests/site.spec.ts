import { expect, test } from '@playwright/test';
import { openMenu } from './popups.ts';

// What search engines and link previews read: the preview tags, robots.txt, the sitemap and
// the page about Wornways. Full addresses name the production site; their paths are checked
// against this preview.
const SITE = 'https://wornways.tkotosz.dev';

test('shows a picture and a title when a link to it is shared', async ({ page, request }) => {
  await page.goto('/');
  const meta = (property: string) =>
    page.locator(`meta[property="${property}"], meta[name="${property}"]`).getAttribute('content');
  expect(await meta('og:title')).toContain('Wornways');
  expect(await meta('og:url')).toBe(`${SITE}/`);
  expect(await meta('twitter:card')).toBe('summary_large_image');
  const image = await meta('og:image');
  expect(image).toBe(`${SITE}/social/preview.jpg`);
  const response = await request.get(new URL(image!).pathname);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toBe('image/jpeg');
});

test('lets crawlers in and lists its pages for them', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.headers()['content-type']).toContain('text/plain');
  expect(await robots.text()).toContain(`Sitemap: ${SITE}/sitemap.xml`);

  const sitemap = await (await request.get('/sitemap.xml')).text();
  const pages = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  expect(pages).toEqual([`${SITE}/`, `${SITE}/about`, `${SITE}/privacy`]);
  for (const page of pages) {
    // Cloudflare Pages serves about.html as /about; the preview serves the file.
    const path = new URL(page).pathname;
    const response = await request.get(path === '/' ? path : `${path}.html`);
    expect(response.ok(), page).toBe(true);
  }
});

test('says what it does on a page without the app, linked from About', async ({ page }) => {
  const worker = await (await page.request.get('/sw.js')).text();
  // The preview picture is for other sites; the installed app never needs it.
  expect(worker).not.toContain('social/');

  await page.goto('/about.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Your activities as one glowing heatmap video',
  );
  await expect(page.getByRole('link', { name: 'Open Wornways' }).first()).toHaveAttribute(
    'href',
    '/',
  );
  await page.getByRole('link', { name: 'Open Wornways' }).first().click();
  await expect(page.getByTestId('sources')).toBeVisible();
  await openMenu(page);
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'About Wornways' }).getByRole('link', {
      name: 'What Wornways does',
    }),
  ).toHaveAttribute('href', '/about.html');
});
