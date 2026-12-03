import { describe, expect, it } from 'vitest';
import { METRICS } from '../../src/replay/metrics.ts';
import { SETTINGS, SettingsError, parseSettings } from '../../src/replay/settings.ts';

/** The error `parseSettings` throws for the input, as "setting: message". */
function errorOf(input: Parameters<typeof parseSettings>[0]): string {
  try {
    parseSettings(input);
  } catch (error) {
    if (error instanceof SettingsError) return `${error.setting}: ${error.message}`;
    throw error;
  }
  throw new Error('parseSettings accepted the input');
}

describe('parseSettings', () => {
  it('fills in the defaults', () => {
    expect(parseSettings({})).toEqual({
      from: null,
      to: null,
      activities: null,
      sports: null,
      minDistanceKm: null,
      maxDistanceKm: null,
      startNear: null,
      endNear: null,
      duration: 30,
      durationSet: false,
      group: 'auto',
      share: 'even',
      groupPace: 'fit',
      overlap: 0,
      pace: 'time',
      endPause: 0,
      trimRadius: 0,
      camera: 'zoom',
      cameraZoom: 100,
      map: true,
      title: null,
      width: 1080,
      height: 1920,
      fps: 30,
      widgets: null,
      totalsCard: false,
      totalsPause: 0,
      totalsWidgets: null,
      units: 'metric',
      layout: 'classic',
      totalsLayout: 'grid-2x2',
      endCard: true,
      watermark: true,
    });
  });

  it('makes a 30 s video unless told otherwise', () => {
    expect(parseSettings({}).duration).toBe(30);
    expect(parseSettings({}).durationSet).toBe(false);
    expect(parseSettings({ duration: '45' }).duration).toBe(45);
    expect(parseSettings({ duration: '45' }).durationSet).toBe(true);
  });

  it('reads the totals card widgets: text and totals, without the elevation chart', () => {
    expect(
      parseSettings({ 'totals-widgets': 'text@50,40;distance@30,50,120' }).totalsWidgets,
    ).toEqual([
      { kind: 'text', text: null, x: 50, y: 40, size: 100 },
      { kind: 'metric', metric: 'distance', label: 'under', x: 30, y: 50, size: 120 },
    ]);
    expect(() => parseSettings({ 'totals-widgets': 'elevation-chart@50,90' })).toThrow(
      '"elevation-chart" is not a widget: text, one of time, moving',
    );
    // A total has its words under it unless told otherwise; the start time is for a single
    // activity.
    expect(parseSettings({ 'totals-widgets': 'distance:off@30,50' }).totalsWidgets).toEqual([
      { kind: 'metric', metric: 'distance', label: 'off', x: 30, y: 50, size: 100 },
    ]);
    expect(() => parseSettings({ 'totals-widgets': 'start@50,50' })).toThrow('is not a widget');
  });

  it('reads an end pause of 0 to 10 seconds, halves included', () => {
    expect(parseSettings({ 'camera-zoom': '150' }).cameraZoom).toBe(150);
    expect(() => parseSettings({ 'camera-zoom': '300' })).toThrow('from 50 to 200');
    expect(parseSettings({ 'end-pause': '2.5' }).endPause).toBe(2.5);
    expect(parseSettings({ 'end-pause': '10' }).endPause).toBe(10);
    expect(() => parseSettings({ 'end-pause': '11' })).toThrow('from 0 to 10');
    expect(() => parseSettings({ 'end-pause': '-1' })).toThrow('from 0 to 10');
    expect(() => parseSettings({ 'end-pause': 'long' })).toThrow('from 0 to 10');
    expect(parseSettings({ 'totals-pause': '1.5' }).totalsPause).toBe(1.5);
    expect(() => parseSettings({ 'totals-pause': '11' })).toThrow('from 0 to 10');
  });

  it('pauses a second on the finished map and on the totals with Recap', () => {
    const recap = parseSettings({ preset: 'recap' });
    expect(recap.endPause).toBe(1);
    expect(recap.totalsPause).toBe(1);
    expect(parseSettings({ preset: 'recap', 'totals-pause': '3' }).totalsPause).toBe(3);
    expect(parseSettings({ preset: 'all-at-once' }).totalsPause).toBe(0);
  });

  it('reads a period as whole days, months or years in local time', () => {
    const october = parseSettings({ from: '2026-10', to: '2026-10' });
    expect(october.from).toBe(new Date(2026, 9, 1).getTime());
    expect(october.to).toBe(new Date(2026, 10, 1).getTime());

    const year = parseSettings({ from: '2026', to: '2026' });
    expect(year.to).toBe(new Date(2027, 0, 1).getTime());

    const days = parseSettings({ from: '2026-08-01', to: '2026-08-14' });
    expect(days.to).toBe(new Date(2026, 7, 15).getTime());
    const leap = parseSettings({ from: '2024-02-29', to: '2024-02-29' });
    expect(leap.from).toBe(new Date(2024, 1, 29).getTime());
    expect(leap.to).toBe(new Date(2024, 2, 1).getTime());
    expect(new Date(parseSettings({ from: '0099' }).from!).getFullYear()).toBe(99);
  });

  it('reads sports, places, size presets and switches', () => {
    const settings = parseSettings({
      sport: 'Ride, Trail Run',
      'start-near': '47.5, 19.05',
      'end-near': '46.9,17.9',
      'end-radius': '300',
      size: 'landscape',
      map: false,
      title: '',
    });

    expect(settings.sports).toEqual(['ride', 'trail-run']);
    expect(settings.startNear).toEqual({ place: { lat: 47.5, lon: 19.05 }, radius: 1000 });
    expect(settings.endNear).toEqual({ place: { lat: 46.9, lon: 17.9 }, radius: 300 });
    expect([settings.width, settings.height]).toEqual([1920, 1080]);
    expect(settings.map).toBe(false);
    expect(settings.title).toBe('');
  });

  it.each([
    [{ duration: '90' }, 'duration: expects a number from 5 to 60, got "90"'],
    [{ duration: 'long' }, 'duration: expects a number from 5 to 60, got "long"'],
    [{ mode: 'all-at-once' }, 'mode: is not a setting'],
    [
      { group: 'year' },
      'group: expects auto or activity or day or week or month or all, got "year"',
    ],
    [{ 'group-pace': 'fast' }, 'group-pace: expects fit or real, got "fast"'],
    [{ camera: 'pan' }, 'camera: expects zoom or fixed or follow or home, got "pan"'],
    [{ from: 'October' }, 'from: expects YYYY-MM-DD, YYYY-MM or YYYY, got "October"'],
    [{ from: '2026-02-29' }, 'from: expects a valid calendar date, got "2026-02-29"'],
    [{ to: '2026-13' }, 'to: expects a valid calendar date, got "2026-13"'],
    [{ to: '2026-04-31' }, 'to: expects a valid calendar date, got "2026-04-31"'],
    [{ from: '2026-10', to: '2026-09' }, 'to: is before the period start'],
    [{ 'min-distance': '-1' }, 'min-distance: expects a distance of 0 km or more, got "-1"'],
    [{ 'min-distance': '10', 'max-distance': '5' }, 'max-distance: is below the minimum distance'],
    [{ 'start-near': 'Budapest' }, 'start-near: expects latitude,longitude, got "Budapest"'],
    [{ 'end-radius': '500' }, 'end-radius: only applies with end-near'],
    [
      { size: '1081x1920' },
      'size: needs even numbers (a video format requirement), got "1081x1920"',
    ],
    [
      { size: 'constructor' },
      'size: expects WxH or one of story, square, landscape, got "constructor"',
    ],
    [{ fps: '25' }, 'fps: expects 24 or 30 or 60, got "25"'],
    [{ speed: '2000' }, 'speed: is not a setting'],
    [{ activity: ' , ' }, 'activity: expects activity ids separated by commas'],
    [{ 'metrics-fields': 'time' }, 'metrics-fields: is not a setting'],
    [{ 'title-position': 'top-left' }, 'title-position: is not a setting'],
    [{ 'elevation-profile': true }, 'elevation-profile: is not a setting'],
    [
      { widgets: 'speed@50,50' },
      `widgets: "speed" is not a widget: text, elevation-chart, heart-rate-chart, power-chart, speed-chart, cadence-chart or one of ${METRICS.join(', ')} at character 12`,
    ],
  ])('rejects %j', (input, message) => {
    expect(errorOf(input)).toBe(message);
  });

  it('reads a list of activity ids', () => {
    expect(parseSettings({ activity: '12, 34,12,' }).activities).toEqual(['12', '34']);
  });

  it('reads open and fractional distance bounds in kilometres', () => {
    expect(parseSettings({ 'min-distance': '2,5' })).toMatchObject({
      minDistanceKm: 2.5,
      maxDistanceKm: null,
    });
    expect(parseSettings({ 'max-distance': '0' })).toMatchObject({
      minDistanceKm: null,
      maxDistanceKm: 0,
    });
  });

  it('takes a radius of up to 20 km around a place', () => {
    const near = (radius: string) =>
      parseSettings({ 'start-near': '47.5,19', 'start-radius': radius });

    expect(near('20000').startNear!.radius).toBe(20000);
    expect(() => near('20100')).toThrow('from 100 to 20000');
  });

  it('fills in a preset, under the settings given with it', () => {
    expect(parseSettings({ preset: 'all-at-once' })).toMatchObject({
      group: 'all',
      groupPace: 'real',
      duration: 30,
    });
    expect(parseSettings({ preset: 'multiday-trip' })).toMatchObject({
      group: 'day',
      share: 'distance',
      groupPace: 'fit',
      duration: 45,
      camera: 'follow',
      totalsCard: true,
      layout: 'hero',
    });
    expect(parseSettings({ preset: 'multiday-trip', duration: '20' }).duration).toBe(20);
    expect(parseSettings({ preset: 'highlight' })).toMatchObject({
      duration: 15,
      camera: 'follow',
    });
    expect(parseSettings({ preset: 'highlight', camera: 'fixed' }).camera).toBe('fixed');
    // Recap plays with the home camera, its length left to the period, and turns the totals
    // card on; a switch given with it wins.
    expect(parseSettings({ preset: 'recap' })).toMatchObject({
      camera: 'home',
      durationSet: false,
      layout: 'hero',
    });
    expect(parseSettings({ preset: 'recap' }).totalsCard).toBe(true);
    expect(parseSettings({ preset: 'recap', 'totals-card': false }).totalsCard).toBe(false);
    expect(parseSettings({ preset: 'all-at-once' }).totalsCard).toBe(false);
    expect(errorOf({ preset: 'race' })).toBe(
      'preset: expects recap or all-at-once or multiday-trip or highlight, got "race"',
    );
  });

  it('reads the grouping, the time share and the paces', () => {
    expect(
      parseSettings({ group: 'all', share: 'distance', 'group-pace': 'real', pace: 'distance' }),
    ).toMatchObject({ group: 'all', share: 'distance', groupPace: 'real', pace: 'distance' });
  });
});

describe('SETTINGS', () => {
  it('names every setting once', () => {
    const names = SETTINGS.map((s) => s.name);

    expect(new Set(names).size).toBe(names.length);
  });
});
