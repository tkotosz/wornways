import { expect, test } from '@playwright/test';
import { offlineMap } from './offline-map.ts';
import {
  openDemo,
  openSection,
  pickPeriod,
  pickPreset,
  pickSource,
  useActivities,
} from './popups.ts';

test('turns the totals card on for Recap, and leaves the switch to the person', async ({
  page,
  context,
}) => {
  page.setDefaultTimeout(15_000);
  await offlineMap(context);
  await openDemo(page, 'All at once');

  const totals = page.getByTestId('group-totals').getByRole('switch', { name: 'Totals card' });
  /** Goes to Ending, where the switch is, and back to Playback. */
  const toEnding = () => openSection(page, 'Ending');
  const toPlayback = () => openSection(page, 'Playback');

  // All at once: off.
  await toEnding();
  await expect(totals).not.toBeChecked();

  // Recap: on.
  await pickPreset(page, 'Recap');
  await toEnding();
  await expect(totals).toBeChecked();

  // A length set keeps Recap, which leaves the length to the period: still on.
  await toPlayback();
  // Recap's length from the period has arrived: typed before it, the length would be replaced.
  await expect(page.getByText(/until you set it/)).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Exact video length in seconds' }).fill('20');
  await page.getByRole('spinbutton', { name: 'Exact video length in seconds' }).press('Enter');
  await expect(page.getByTestId('replay-summary')).toHaveText('20 seconds · Recap');
  // Another camera makes it Custom, which starts from Recap's values: still on.
  await page.getByRole('button', { name: /Fine-tune playback/ }).click();
  await page.getByTestId('group-camera').getByRole('button', { name: 'Zooms out' }).click();
  await expect(page.getByTestId('replay-summary')).toContainText('Custom playback');
  await toEnding();
  await expect(totals).toBeChecked();

  // Switched off under Recap, it stays off.
  await pickPreset(page, 'Recap');
  await toEnding();
  await totals.click();
  await expect(totals).not.toBeChecked();
  await toPlayback();
  await toEnding();
  await expect(totals).not.toBeChecked();
});

test('arranges the totals card as widgets: the totals without the title, then more', async ({
  page,
  context,
}) => {
  page.setDefaultTimeout(15_000);
  await offlineMap(context);
  await openDemo(page, 'Recap');
  await openSection(page, 'Ending');

  // The card starts with activities, distance, moving time and climb (the demo activities
  // have heights), without the title, drawn by the page over the bare card.
  const onCard = page.locator('[data-widget]');
  await expect(onCard).toHaveCount(4);
  await expect(page.getByTestId('widget-0')).toContainText('25');
  await expect(page.getByTestId('widget-0')).toContainText('activities');
  await expect(page.getByTestId('widget-3')).toContainText('15,423 m');
  await expect(page.getByTestId('widget-3')).toContainText('total climb');

  // Its strip adds a text or a total; there is no chart and no watermark on the card.
  await expect(page.getByRole('switch', { name: 'Elevation chart' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Show watermark' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add a total' }).click();
  const totals = page.getByRole('dialog', { name: 'Totals' });
  await expect(totals.getByRole('button', { name: / Total distance$/ })).toBeDisabled();
  await totals.getByRole('button', { name: / Moving days$/ }).click();
  await expect(onCard).toHaveCount(5);
  await expect(page.getByTestId('widget-4')).toContainText('moving day');
  // Picked, its settings open beside the picture: its words go where its label position puts
  // them, in words of its own.
  const picked = page.getByRole('dialog', { name: 'Moving days' });
  const label = picked.getByRole('radiogroup', { name: 'Label position' });
  await expect(label.getByRole('radio', { name: /^Under/ })).toBeChecked();
  await label.getByRole('radio', { name: /^After/ }).click();
  await expect(page.getByTestId('widget-4').locator('.words.beside.after')).toHaveText(
    /moving days?/,
  );
  await label.getByRole('radio', { name: /^Above/ }).click();
  await expect(page.getByTestId('widget-4').locator('.words.above')).toHaveText(/moving days?/);
  await picked.getByRole('textbox', { name: 'Label text' }).fill('days on the bike');
  await expect(page.getByTestId('widget-4')).toContainText('days on the bike');
  await page.getByRole('button', { name: '✓ Done' }).click();
  await page.getByRole('button', { name: 'Add a text' }).click();
  await page.keyboard.type('What a spring');
  await page.keyboard.press('Enter');
  await expect(onCard).toHaveCount(6);
  await expect(page.getByTestId('widget-5')).toContainText('What a spring');

  // A picked one moves and goes with the keyboard, as over the replay.
  const before = (await page.getByTestId('widget-0').boundingBox())!;
  await page.getByTestId('widget-0').focus();
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(async () => (await page.getByTestId('widget-0').boundingBox())!.x)
    .toBeGreaterThan(before.x);
  await page.keyboard.press('Delete');
  await expect(onCard).toHaveCount(5);
  await expect(page.getByTestId('widget-0')).not.toContainText('activities');

  // Switched off, the card and its widgets go.
  await page.getByTestId('group-totals').getByRole('switch', { name: 'Totals card' }).click();
  await expect(onCard).toHaveCount(0);
});

test('offers the totals card for a single activity too, off until switched on', async ({
  page,
  context,
}) => {
  page.setDefaultTimeout(15_000);
  await offlineMap(context);
  await page.goto('/');
  await pickSource(page, 'demo');
  await pickPeriod(page);
  await page.getByRole('checkbox', { name: 'Select all shown' }).click();
  await page.getByTestId('chosen').getByText('Easy run').click();
  // One activity: a Highlight, without asking.
  await useActivities(page);
  await openSection(page, 'Ending');
  await expect(page.getByTestId('group-end-card')).toBeVisible();
  const totals = page.getByTestId('group-totals').getByRole('switch', { name: 'Totals card' });
  await expect(totals).not.toBeChecked();
  await totals.check();
  // Its values are one activity's, arranged in the card's layout, which can be picked.
  const onCard = page.locator('[data-widget]');
  await expect(onCard.first()).toContainText('distance');
  await expect(page.getByRole('button', { name: 'Layout: 2 × 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Layout: 2 × 2' }).click();
  const sheet = page.getByRole('dialog', { name: 'Layout' });
  await sheet.getByRole('radio', { name: 'Column' }).click();
  await page.keyboard.press('Escape');
  // Arrange, from the strip: one under another.
  await page.getByRole('button', { name: 'Arrange the widgets in the layout' }).click();
  await expect
    .poll(async () => {
      const xs = await onCard.evaluateAll((elements) =>
        elements.map((element) => {
          const box = element.getBoundingClientRect();
          return Math.round(box.left + box.width / 2);
        }),
      );
      return new Set(xs).size;
    })
    .toBe(1);
});

test('pauses a second on the map and on the totals with Recap, the totals pause with the card', async ({
  page,
  context,
}) => {
  page.setDefaultTimeout(15_000);
  await offlineMap(context);
  await openDemo(page, 'Recap');
  await openSection(page, 'Ending');
  const endPause = page.getByRole('slider', { name: 'End pause' });
  const totalsPause = page
    .getByTestId('group-totals')
    .getByRole('slider', { name: 'Totals pause' });
  await expect(endPause).toHaveValue('1');
  await expect(totalsPause).toHaveValue('1');

  // Set apart from the preset; without the totals card there is no pause after it.
  await totalsPause.fill('2.5');
  await totalsPause.dispatchEvent('change');
  await expect(totalsPause).toHaveValue('2.5');
  await page.getByTestId('group-totals').getByRole('switch', { name: 'Totals card' }).click();
  await expect(totalsPause).toBeHidden();
});

test('starts a multiday trip as Hero with the elevation chart, and its days on the totals card', async ({
  page,
  context,
}) => {
  page.setDefaultTimeout(15_000);
  await offlineMap(context);
  await openDemo(page, 'Multiday trip');

  // Over the replay: the Hero layout, the elevation chart along the bottom.
  await openSection(page, 'Overlay');
  await expect(page.getByRole('button', { name: /^Layout: / })).toHaveAccessibleName(
    'Layout: Hero',
  );
  await expect(page.getByRole('button', { name: /^Elevation chart on the picture/ })).toBeVisible();

  // After it, the totals card, on: days, distance, moving time and climb.
  await openSection(page, 'Ending');
  await expect(
    page.getByTestId('group-totals').getByRole('switch', { name: 'Totals card' }),
  ).toBeChecked();
  const onCard = page.locator('[data-widget]');
  await expect(onCard).toHaveCount(4);
  await expect(page.getByTestId('widget-0')).toContainText('days');
  await expect(page.getByTestId('widget-1')).toContainText('total distance');
  await expect(page.getByTestId('widget-2')).toContainText('total moving time');
  await expect(page.getByTestId('widget-3')).toContainText('total climb');
});
