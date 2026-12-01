import { describe, expect, it } from 'vitest';
import { adjustSettings } from '../src/adjust.ts';
import type { ActivitySummary } from '../src/messages.ts';
import {
  activitiesInYear,
  offeredYear,
  offersYearVideo,
  withoutYearTitle,
  yearAdjustments,
  yearChoice,
} from '../src/year-video.ts';

const activity = (id: string, day: string): ActivitySummary => ({
  id,
  name: id,
  sport: 'ride',
  startTime: new Date(`${day}T08:00:00`).getTime(),
  distanceM: 20_000,
});

describe('offeredYear', () => {
  it('offers the current year', () => {
    expect(offeredYear(new Date(2026, 11, 15))).toEqual({ year: 2026, period: 'this-year' });
    expect(offeredYear(new Date(2026, 1, 1))).toEqual({ year: 2026, period: 'this-year' });
  });

  it('offers the year just ended in January', () => {
    expect(offeredYear(new Date(2027, 0, 10))).toEqual({ year: 2026, period: 'last-year' });
    expect(offeredYear(new Date(2027, 0, 31))).toEqual({ year: 2026, period: 'last-year' });
  });
});

describe('offersYearVideo', () => {
  const activities = [
    activity('a', '2025-12-31'),
    activity('b', '2026-01-01'),
    activity('c', '2026-06-15'),
  ];

  it('counts the activities that started in the year', () => {
    expect(activitiesInYear(activities, 2026)).toBe(2);
    expect(activitiesInYear(activities, 2025)).toBe(1);
  });

  it('needs two activities of the year when the whole list is known', () => {
    expect(offersYearVideo(activities, 2026, true)).toBe(true);
    expect(offersYearVideo(activities, 2025, true)).toBe(false);
  });

  it('shows for a connected service, whose list is only the period picked', () => {
    expect(offersYearVideo([], 2026, false)).toBe(true);
  });
});

describe('the year video', () => {
  it('chooses every activity of the year, all ticked', () => {
    expect(yearChoice({ year: 2026, period: 'this-year' })).toMatchObject({
      period: 'this-year',
      sports: null,
      minDistanceKm: '',
      excluded: [],
    });
  });

  it('is a recap with the totals card and the title, over the person’s other choices', () => {
    const adjustments = yearAdjustments(
      { preset: 'all-at-once', size: 'square', 'totals-card': false, widgets: 'count@50,50' },
      2026,
    );
    expect(adjustSettings(adjustments, 'several')).toEqual({
      preset: 'recap',
      size: 'square',
      'totals-card': true,
      title: 'My 2026',
    });
  });

  it('keeps the widgets arranged for a recap already', () => {
    const adjustments = yearAdjustments({ preset: 'recap', widgets: 'count@50,50' }, 2026);
    expect(adjustments['widgets']).toBe('count@50,50');
  });

  it('leaves its title for any other choice', () => {
    const adjustments = yearAdjustments({ size: 'square' }, 2026);
    expect(withoutYearTitle(adjustments)).not.toHaveProperty('year-title');
    expect(withoutYearTitle(adjustments)).toHaveProperty('size', 'square');
  });
});
