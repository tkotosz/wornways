import { describe, expect, it } from 'vitest';
import { planReplay } from '../../src/replay/plans.ts';
import { parseSettings } from '../../src/replay/settings.ts';
import { fitView } from '../../src/replay/view.ts';
import { homeCamera, homePlan } from '../../src/replay/home-camera.ts';
import { STRIDE, type Track } from '../../src/track/types.ts';

let ids = 0;

/** A track through these [lat, lon] corners, a point every ~50 m, at ~25 km/h. */
function track(corners: [number, number][], day: Date, sport = 'ride'): Track {
  const xy: number[][] = [];
  for (let c = 1; c < corners.length; c++) {
    const [a, b] = [corners[c - 1], corners[c]];
    const km = Math.hypot(
      (b[0] - a[0]) * 111,
      (b[1] - a[1]) * 111 * Math.cos((a[0] * Math.PI) / 180),
    );
    const n = Math.max(2, Math.round(km * 20));
    for (let i = 0; i < n; i++)
      xy.push([a[1] + ((b[1] - a[1]) * i) / n, a[0] + ((b[0] - a[0]) * i) / n]);
  }
  const last = corners[corners.length - 1];
  xy.push([last[1], last[0]]);
  const points = new Float64Array(xy.length * STRIDE);
  xy.forEach(([lon, lat], i) => points.set([lon, lat, 0, i * 7.2], i * STRIDE));
  return {
    id: `t${ids++}`,
    name: `${sport} ${day.toDateString()}`,
    sport,
    startTime: day.getTime(),
    points,
  };
}

/** A square loop of about `km` from a start, heading east first. */
function loop(lat: number, lon: number, km: number, day: Date, sport = 'ride'): Track {
  const side = km / 4 / 111;
  const east = side / Math.cos((lat * Math.PI) / 180);
  return track(
    [
      [lat, lon],
      [lat, lon + east],
      [lat + side, lon + east],
      [lat + side, lon],
      [lat, lon],
    ],
    day,
    sport,
  );
}

const day = (month: number, date: number) => new Date(2026, month - 1, date, 9);
const HOME: [number, number] = [47.1, 17.9];

/** A year at home: two loops a week of 60–80 km, January to December. */
function homeYear(): Track[] {
  const tracks: Track[] = [];
  for (let month = 1; month <= 12; month++)
    for (const date of [2, 5, 9, 12, 16, 19, 23, 26])
      tracks.push(
        loop(HOME[0] + (date % 7) * 0.01, HOME[1] + (date % 5) * 0.01, 60 + date, day(month, date)),
      );
  return tracks;
}

/** A ride from home to a place 120 km away, as a tour away from home is. */
const tour = (date: Date) => track([HOME, [47.9, 19.2]], date);

const byDate = (tracks: Track[]) => [...tracks].sort((a, b) => a.startTime - b.startTime);

describe('homePlan', () => {
  it('plays home a month at a time and follows what leaves it', () => {
    const away = [
      // A tour from home far out.
      tour(day(6, 6)),
      // A trip elsewhere: two days of loops, 300 km away.
      loop(46.0, 14.5, 60, day(8, 15)),
      loop(46.0, 14.5, 70, day(8, 16)),
    ];
    const tracks = byDate([...homeYear(), ...away]);
    const plan = homePlan(tracks, 60, 1080, 1920);
    const followed = plan.steps.filter((s) => s.kind === 'follow').map((s) => tracks[s.tracks[0]]);
    expect(followed).toEqual(away);
    expect(plan.grouping).toBe('month');
    // Home's twelve months, split where something away comes between.
    expect(plan.steps.filter((s) => s.kind === 'home').length).toBeGreaterThanOrEqual(12);
    // In date order, each step after the one before, all within the video.
    const windows = plan.timeline.windows!;
    const starts = plan.steps.map((s) => windows[s.tracks[0]].start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    const end = Math.max(...windows.map((w) => w.start + w.duration));
    expect(end).toBeLessThanOrEqual(60);
  });

  it('heads every step with its month, followed activities too', () => {
    const away = loop(46.0, 14.5, 60, day(8, 15));
    const tracks = byDate([...homeYear(), away]);
    const plan = homePlan(tracks, 60, 1080, 1920);
    const window = plan.timeline.windows![tracks.indexOf(away)];
    const label = plan.timeline.label!(window.start + window.duration / 2, 'dmy');
    expect(label).toBe('August 2026');
  });

  it('never moves the camera for short or virtual activities away', () => {
    const short = loop(46.0, 14.5, 2, day(5, 2));
    const virtual = loop(-11.6, 166.9, 40, day(5, 9), 'virtual-ride');
    const tracks = byDate([...homeYear(), short, virtual]);
    const plan = homePlan(tracks, 60, 1080, 1920);
    expect(plan.steps.filter((s) => s.kind === 'follow')).toEqual([]);
    // Still drawn, with the step before.
    const drawn = plan.steps.flatMap((s) => s.tracks);
    expect(drawn).toContain(tracks.indexOf(short));
    expect(drawn).toContain(tracks.indexOf(virtual));
  });

  it('plays a short selection finer than a month at a time', () => {
    const tracks = byDate(
      [2, 4, 6, 9, 11, 13].map((date) => loop(HOME[0], HOME[1] + date * 0.01, 40, day(4, date))),
    );
    const plan = homePlan(tracks, 60, 1080, 1920);
    expect(plan.grouping).toBe('activity');
    expect(plan.steps).toHaveLength(6);
  });

  it('follows wider instead of racing when there is much to follow', () => {
    // A long ride somewhere far every week.
    const trips = Array.from({ length: 40 }, (_, i) =>
      loop(44 + (i % 5), 5 + (i % 8), 150, new Date(2026, 0, 4 + i * 7, 8)),
    );
    const plan = homePlan(byDate([...homeYear(), ...trips]), 60, 1080, 1920);
    expect(plan.followWider).toBeGreaterThan(1);
  });
});

describe('homeCamera', () => {
  const fps = 30;
  const centre = (camera: ReturnType<typeof homeCamera>, f: number) => {
    const area = { x: 1080 * 0.06, y: 1920 * 0.1, w: 1080 * 0.88, h: 1920 * 0.7 };
    return {
      x: (area.x + area.w / 2 - camera.tx[f]) / camera.zoom[f],
      y: (area.y + area.h / 2 - camera.ty[f]) / camera.zoom[f],
    };
  };

  it('is where a followed activity starts before it is drawn, and moves without jumps', () => {
    // A trip of stages, each starting where the one before ended.
    const stages = [
      [46.05, 14.5],
      [46.3, 14.0],
      [46.0, 13.7],
      [45.7, 13.9],
      [45.9, 14.4],
    ] as [number, number][];
    const trip = stages.slice(1).map((to, i) => track([stages[i], to], day(8, 15 + i)));
    const tracks = byDate([...homeYear(), ...trip]);
    const plan = homePlan(tracks, 60, 1080, 1920);
    const view = fitView(tracks, 1080, 1920);
    const camera = homeCamera(tracks, plan, view, fps);
    const windows = plan.timeline.windows!;

    for (const stage of trip) {
      const k = tracks.indexOf(stage);
      const f = Math.round(windows[k].start * fps);
      // Nothing of it is drawn yet when the camera is there.
      expect(plan.timeline.progress(k, (f - 1) / fps)).toBe(0);
      const at = centre(camera, f);
      const startX = ((stage.points[0] + 180) / 360) * view.scale + view.offX;
      expect(Math.abs(at.x - startX) * camera.zoom[f]).toBeLessThan(1080 * 0.05);
    }

    // No frame moves the map much more than the frames around it.
    const moved = [0];
    for (let f = 1; f < camera.zoom.length; f++) {
      const a = centre(camera, f - 1);
      const b = centre(camera, f);
      moved.push((Math.hypot(b.x - a.x, b.y - a.y) * camera.zoom[f]) / 1080);
    }
    for (let f = 2; f < moved.length - 2; f++) {
      const around = (moved[f - 2] + moved[f + 2]) / 2;
      expect(moved[f] < 0.02 || moved[f] < 3 * around).toBe(true);
    }
  });

  it('keeps one zoom while following at a calm pace, and takes the zoom setting', () => {
    const tracks = byDate([...homeYear(), tour(day(6, 6))]);
    const view = fitView(tracks, 1080, 1920);
    const zooms = (closer: number) => {
      const plan = homePlan(tracks, 60, 1080, 1920, closer);
      const camera = homeCamera(tracks, plan, view, fps);
      const followed = plan.steps.find((s) => s.kind === 'follow')!.tracks[0];
      const w = plan.timeline.windows![followed];
      return {
        // The start: home.
        home: camera.zoom[0],
        following: camera.zoom[Math.round((w.start + w.duration / 2) * fps)],
      };
    };
    expect(homePlan(tracks, 60, 1080, 1920).followWider).toBe(1);
    const usual = zooms(1);
    expect(usual.following).toBeCloseTo(usual.home, 3);
    expect(zooms(2).home).toBeCloseTo(usual.home * 2, 1);
  });

  it('ends on the whole map: pulls back to the base view after the last step and holds it', () => {
    const tracks = byDate([...homeYear(), tour(day(6, 6))]);
    const plan = homePlan(tracks, 60, 1080, 1920);
    const camera = homeCamera(tracks, plan, fitView(tracks, 1080, 1920), fps);
    const last = plan.steps[plan.steps.length - 1];
    const lastEnd = Math.max(
      ...last.tracks.map((k) => {
        const w = plan.timeline.windows![k];
        return Math.round((w.start + w.duration) * fps);
      }),
    );
    // Close on home while the last month is drawn: the tour reaches far past it.
    expect(camera.zoom[lastEnd - 1]).toBeGreaterThan(1.5);
    // The base view (zoom 1, no shift) for the last half second at least.
    const frames = camera.zoom.length;
    for (let f = frames - Math.round(0.5 * fps); f < frames; f++) {
      expect(camera.zoom[f]).toBe(1);
      expect(camera.tx[f]).toBeCloseTo(0, 6);
      expect(camera.ty[f]).toBeCloseTo(0, 6);
    }
    // Getting there takes a while: no cut.
    const out = camera.zoom.findIndex((z, f) => f >= lastEnd && z === 1);
    expect(out - lastEnd).toBeGreaterThan(0.5 * fps);
  });

  it('draws a short ride where a followed one ends after it, and holds there meanwhile', () => {
    const away = tour(day(7, 4));
    // That evening, a short ride up there; and one far away, out of sight.
    const evening = loop(47.9, 19.2, 3, new Date(2026, 6, 4, 18));
    const far = loop(46.0, 14.5, 2, new Date(2026, 6, 4, 19));
    const tracks = byDate([...homeYear(), away, evening, far]);
    const plan = homePlan(tracks, 60, 1080, 1920);
    const step = plan.steps.find((s) => s.kind === 'follow')!;
    expect(step.tracks).toEqual([away, evening, far].map((t) => tracks.indexOf(t)));
    const windows = plan.timeline.windows!;
    const [followed, after, along] = step.tracks.map((k) => windows[k]);
    // The short ride in sight once the followed one is drawn; the far one along with it.
    expect(after.start).toBeCloseTo(followed.start + followed.duration);
    expect(along.start).toBeCloseTo(followed.start);

    // The camera stays where the followed ride ends until the short ride is drawn.
    const camera = homeCamera(tracks, plan, fitView(tracks, 1080, 1920), fps);
    const ended = centre(camera, Math.round((followed.start + followed.duration) * fps));
    const drawn = centre(camera, Math.round((after.start + after.duration) * fps) - 1);
    expect(Math.hypot(drawn.x - ended.x, drawn.y - ended.y)).toBeLessThan(1);
  });
});

describe('the recap preset', () => {
  it('plans a year with the home camera and tells what it plays', () => {
    const tracks = byDate([...homeYear(), tour(day(6, 6))]);
    const plan = planReplay(tracks, parseSettings({ preset: 'recap' }));
    expect(plan.camera).toBe('home');
    expect(plan.timeline.duration).toBe(60);
    expect(plan.lengthFromPeriod).toBe(true);
    expect(plan.home).toEqual({ homeSteps: expect.any(Number), unit: 'month', followed: 1 });
  });

  it('takes its length from the period, unless a length is set', () => {
    const lengthOf = (first: number, last: number, input = {}) => {
      const tracks = homeYear().filter((t) => {
        const month = new Date(t.startTime).getMonth() + 1;
        return month >= first && month <= last;
      });
      return planReplay(tracks, parseSettings({ preset: 'recap', ...input })).timeline.duration;
    };
    // A month (2 to 26 July), three months (2 May to 26 July: 85 days), half a year or more.
    expect(lengthOf(7, 7)).toBe(30);
    expect(lengthOf(5, 7)).toBe(Math.round(30 + (30 * (85 - 31)) / (182 - 31)));
    expect(lengthOf(1, 7)).toBe(60);
    expect(lengthOf(1, 12)).toBe(60);
    // Set, it is exact, also for a month.
    expect(lengthOf(7, 7, { duration: '45' })).toBe(45);
    const tracks = homeYear().filter((t) => new Date(t.startTime).getMonth() === 6);
    expect(
      planReplay(tracks, parseSettings({ preset: 'recap', duration: '45' })).lengthFromPeriod,
    ).toBe(false);
  });

  it('heads a short selection by its weeks, cut to its days, and a trip by its day', () => {
    // August, two rides a day at home, and a ride far away on Wednesday the 12th.
    const august: Track[] = [];
    for (let date = 1; date <= 31; date++)
      for (const hour of [8, 17])
        august.push(loop(HOME[0], HOME[1], 40, new Date(2026, 7, date, hour)));
    const away = loop(46.0, 14.5, 60, new Date(2026, 7, 12, 12));
    const tracks = byDate([...august, away]);
    const plan = homePlan(tracks, 30, 1080, 1920);
    expect(plan.grouping).toBe('week');
    const windows = plan.timeline.windows!;
    const headline = (k: number) => plan.timeline.label!(windows[k].start + 0.01, 'dmy');
    // The first week starts on Monday 27 July, the last one ends on Sunday 6 September.
    expect(headline(0)).toBe('1–2 Aug 2026');
    expect(headline(tracks.length - 1)).toBe('31 Aug 2026');
    expect(headline(tracks.indexOf(away))).toBe('12 Aug 2026');
    // A week in between, whole.
    expect(headline(tracks.findIndex((t) => new Date(t.startTime).getDate() === 4))).toBe(
      '3–9 Aug 2026',
    );
  });
});
