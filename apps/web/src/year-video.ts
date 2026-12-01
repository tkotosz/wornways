// The year video, offered by a card at the top of the activities: every activity of a
// year as a recap with the totals card, titled "My 2026". One tap sets the choice and the
// settings; the editor then opens on them, without asking for a preset.

import { withPreset, type Adjustments } from './adjust.ts';
import { NO_CHOICE, type Choice, type Period } from './choice.ts';
import type { ActivitySummary } from './messages.ts';

/** The year offered, and the period that picks it. */
export type YearOffer = { year: number; period: Extract<Period, 'this-year' | 'last-year'> };

/**
 * The year to offer on this day: the current one, except in January, when the new year has
 * hardly any activities yet and the year just ended is the one people look back on.
 */
export function offeredYear(today: Date): YearOffer {
  return today.getMonth() === 0
    ? { year: today.getFullYear() - 1, period: 'last-year' }
    : { year: today.getFullYear(), period: 'this-year' };
}

/** How many of these activities started in this year, in local time. */
export const activitiesInYear = (activities: ActivitySummary[], year: number): number =>
  activities.filter((a) => new Date(a.startTime).getFullYear() === year).length;

/**
 * Whether the card shows. A year video needs at least two activities (one is a Highlight).
 * A connected service lists only the period picked, so its count is not known before the
 * year is asked for: the card shows, and the list then tells what the year holds.
 */
export function offersYearVideo(
  activities: ActivitySummary[],
  year: number,
  listsAll: boolean,
): boolean {
  return !listsAll || activitiesInYear(activities, year) >= 2;
}

/** Every activity of the year, all ticked, no other filter. */
export const yearChoice = (offer: YearOffer): Choice => ({ ...NO_CHOICE, period: offer.period });

/**
 * The year video's settings over the person's own: the Recap preset (its widgets as it
 * starts them unless it was in use already), the totals card on, and the year's title. The
 * frame, map and other choices stay as they are.
 */
export function yearAdjustments(adjustments: Adjustments, year: number): Adjustments {
  return {
    ...withPreset(adjustments, 'recap', 'several'),
    'totals-card': true,
    'year-title': yearTitle(year),
  };
}

export const yearTitle = (year: number) => `My ${year}`;

/** The adjustments without the year video's title, for any other choice of activities. */
export function withoutYearTitle(adjustments: Adjustments): Adjustments {
  if (!('year-title' in adjustments)) return adjustments;
  return Object.fromEntries(Object.entries(adjustments).filter(([name]) => name !== 'year-title'));
}
