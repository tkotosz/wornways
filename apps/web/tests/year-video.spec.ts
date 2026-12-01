import { expect, test } from '@playwright/test';
import { offlineMap } from './offline-map.ts';
import {
  activitiesPopup,
  openActivities,
  openSection,
  pickSource,
  presetPopup,
  useActivities,
} from './popups.ts';

// The demo's 25 activities are in April 2026.

test('makes the year video in one tap, then titles another choice after its period', async ({
  page,
  context,
}) => {
  page.setDefaultTimeout(15_000);
  await offlineMap(context);
  await page.clock.setFixedTime(new Date('2026-12-15T10:00:00'));
  await page.goto('/');
  await pickSource(page, 'demo');
  const card = page.getByTestId('year-card');
  await expect(card).toContainText('Your 2026 in one video');
  await card.getByRole('button', { name: 'Make it' }).click();

  // Straight to the editor, as a recap of the whole year: no preset to pick.
  await expect(page.getByRole('button', { name: 'Activities: 25' })).toBeVisible();
  await expect(presetPopup(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Preset: Recap' })).toBeVisible();
  await openSection(page, 'Overlay');
  await expect(page.getByTestId('widget-0')).toHaveText(/^My 2026/);
  await openSection(page, 'Ending');
  await expect(page.getByRole('switch', { name: /Totals card/ })).toBeChecked();

  // Any other choice of activities is titled after what it shows again.
  await openActivities(page);
  await activitiesPopup(page).getByTestId('chosen').getByText('Easy run').click();
  await useActivities(page);
  await expect(page.getByRole('button', { name: 'Activities: 24' })).toBeVisible();
  await openSection(page, 'Overlay');
  await expect(page.getByTestId('widget-0')).toHaveText(/^2026/);
});

test('offers the year just ended in January, and no year without activities', async ({
  page,
  context,
}) => {
  page.setDefaultTimeout(15_000);
  await offlineMap(context);
  await page.clock.setFixedTime(new Date('2027-01-10T10:00:00'));
  await page.goto('/');
  await pickSource(page, 'demo');
  const card = page.getByTestId('year-card');
  await expect(card).toContainText('Your 2026 in one video');
  await card.getByRole('button', { name: 'Make it' }).click();
  await expect(page.getByRole('button', { name: 'Activities: 25' })).toBeVisible();

  await page.clock.setFixedTime(new Date('2028-03-01T10:00:00'));
  await page.reload();
  await expect(activitiesPopup(page).or(page.getByTestId('sources')).first()).toBeVisible();
  if (await page.getByTestId('sources').isVisible()) await pickSource(page, 'demo');
  await expect(activitiesPopup(page)).toBeVisible();
  await expect(page.getByTestId('year-card')).toHaveCount(0);
});
