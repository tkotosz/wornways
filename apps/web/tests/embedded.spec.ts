// The embedded app inside a made-up training log (embedded-host/), which has its activities.

import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { offlineMap } from './offline-map.ts';

const ORIGIN = 'http://localhost:4181';

type Asked = {
  files: string[];
  renders: { activities: string[]; settings: Record<string, unknown>; timeZone: string }[];
};
const asked = (page: Page) => page.evaluate('window.asked') as Promise<Asked>;

async function open(page: Page, button = 'Make a video', query = ''): Promise<FrameLocator> {
  await offlineMap(page.context());
  await page.goto(`${ORIGIN}/log${query}`);
  await page.getByRole('button', { name: button, exact: true }).click();
  return page.frameLocator('iframe');
}

const activities = (app: FrameLocator) =>
  app.getByRole('dialog', { name: 'Choose your activities' });
const use = (app: FrameLocator) => app.getByRole('button', { name: /^Use \d+ activit/ }).click();
const sections = (app: FrameLocator) => app.getByRole('navigation', { name: 'Sections' });
const render = (app: FrameLocator) =>
  app.getByRole('button', { name: 'Render', exact: true }).click();

test('works on the activities of the page around it, without sources', async ({ page }) => {
  const app = await open(page);
  await expect(activities(app)).toBeVisible();
  await app.getByRole('button', { name: 'All time' }).click();
  await expect(app.getByTestId('chosen-count')).toContainText('4 of 4 activities selected');
  await expect(app.getByRole('button', { name: 'Switch source' })).toHaveCount(0);
  // Garmin's names of sports read as the app's own.
  await expect(app.getByRole('button', { name: 'Walk', exact: true })).toBeVisible();

  // One has no usable route: it is taken off the list, with a word about it.
  await use(app);
  await expect(app.getByText('had no usable route')).toBeVisible();
  await expect(app.getByTestId('chosen-count')).toContainText('3 of 3 activities selected');
  await use(app);
  await expect(sections(app)).toBeVisible();
  await expect(app.getByRole('button', { name: /^Source/ })).toHaveCount(0);

  // The tracks are kept: opened again, nothing is asked for twice.
  const before = (await asked(page)).files.filter((id) => id !== 'a3').length;
  expect(before).toBe(3);
  await app.getByRole('button', { name: 'Close and go back to Training log' }).click();
  await expect(page.getByText('Closed')).toBeVisible();
  await page.getByRole('button', { name: 'Make a video', exact: true }).click();
  await use(app);
  await expect(activities(app)).toBeVisible();
  await use(app);
  await expect(sections(app)).toBeVisible();
  expect((await asked(page)).files.filter((id) => id !== 'a3').length).toBe(before);
});

test('opens with one activity, under its name in the list, and makes its video', async ({
  page,
}) => {
  const app = await open(page, 'Make a video of Hill ride');
  await expect(sections(app)).toBeVisible();
  await expect(app.getByRole('button', { name: 'Activities: 1' })).toBeVisible();

  await render(app);
  const where = app.getByRole('dialog', { name: 'Make your video' });
  await expect(where).toContainText('The log makes it and tells you when it is done.');
  await where.getByRole('button', { name: /^Render now/ }).click();
  const video = app.getByRole('dialog', { name: 'Your video' });
  await expect(video.getByTestId('result')).toBeVisible({ timeout: 150_000 });
  await expect(video.getByRole('link', { name: 'Download' })).toBeVisible();

  // Made already: Render shows it again, without asking where.
  await video.getByRole('button', { name: 'Close' }).click();
  await render(app);
  await expect(video.getByTestId('result')).toBeVisible();
});

test('hands the video to the page around it, to make in the background', async ({ page }) => {
  const app = await open(page);
  await use(app);
  await expect(sections(app)).toBeVisible();
  await render(app);
  await app.getByRole('button', { name: /^Render in the background/ }).click();
  await expect(app.getByText('Your video is being made.')).toBeVisible();
  await expect(sections(app)).toBeVisible();

  const { renders } = await asked(page);
  expect(renders).toHaveLength(1);
  expect(renders[0]!.activities.sort()).toEqual(['a1', 'a2']);
  expect(renders[0]!.timeZone).toBe('UTC');
  expect(renders[0]!.settings).toMatchObject({ from: expect.any(String), to: expect.any(String) });
  expect(renders[0]!.settings).not.toHaveProperty('activity');
  expect(renders[0]!.settings).not.toHaveProperty('sport');
});

test('says why the background is off, and does not ask where when there is no choice', async ({
  page,
}) => {
  let app = await open(page, 'Make a video of Hill ride', '?old');
  await expect(sections(app)).toBeVisible();
  await render(app);
  const background = app.getByRole('button', { name: /^Render in the background/ });
  await expect(background).toBeDisabled();
  await expect(background).toContainText('The log has an older Wornways.');

  app = await open(page, 'Make a video of Hill ride', '?alone');
  await expect(sections(app)).toBeVisible();
  await render(app);
  await expect(app.getByRole('dialog', { name: 'Your video' })).toBeVisible();
});

test('goes back with the browser: a popup first, then the page around it', async ({ page }) => {
  const app = await open(page, 'Make a video of Hill ride');
  await expect(sections(app)).toBeVisible();
  await app.getByRole('button', { name: 'Activities: 1' }).click();
  await expect(activities(app)).toBeVisible();
  // Not page.goBack(): that waits for the page around the app, which stays where it is.
  await page.evaluate('history.back()');
  await expect(activities(app)).toHaveCount(0);
  await expect(sections(app)).toBeVisible();

  // Nothing chosen yet: closing the activities closes the app.
  await page.goto(`${ORIGIN}/log`);
  await page.getByRole('button', { name: 'Make a video', exact: true }).click();
  await activities(app).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('Closed')).toBeVisible();
});

test('tells what went wrong when the list cannot be read', async ({ page }) => {
  const app = await open(page, 'Make a video', '?offline');
  await expect(app.getByText('The log could not be read.')).toBeVisible();
  await expect(app.getByRole('button', { name: 'Try again' })).toBeVisible();
  await page.goto(`${ORIGIN}/tools/video/embedded.html`);
  await expect(page.getByText('for use inside another page')).toBeVisible();
});
