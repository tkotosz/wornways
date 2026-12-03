// The home camera: activities in date order, from a week to a year or more, with a calm
// camera at one zoom all along:
//
// - Home, where most of the distance starts, is framed; activities that stay in its frame are
//   drawn together a month at a time (a week at the most for a selection of a month or less,
//   finer when there is time for it).
// - Every other activity (one that leaves home's frame, or starts outside it) is followed on
//   its own, at the same zoom, the map scrolling under it at a steady pace (a little wider
//   only when there is so much to follow that the pace would race). Short ones, and virtual
//   ones (their positions lie in a game's world), never move the camera.
// - Between steps the camera moves first and the drawing waits for it: a pan, or for a long
//   jump a pan that zooms out on the way and back in.
// - The video ends on the whole map: the camera pulls back to show every activity.

import { trackLengthM } from '../track/clean.ts';
import { distanceM, mercatorX, mercatorY } from '../track/geo.ts';
import { STRIDE, type Track } from '../track/types.ts';
import type { CameraPath } from './camera.ts';
import { dateSpan, dayText, monthText, type DateFormat } from './formats.ts';
import { projectTrack } from './project.ts';
import type { Timeline, TimelineEntry } from './timeline.ts';
import { trackArea, type View } from './view.ts';

/** Activities starting this close to home's busiest start are home's. */
const HOME_RADIUS_M = 40_000;
/** The share of home's points left out on each side of its frame. */
const HOME_TRIM = 0.02;
/** Home's frame is this much wider than the box of where its activities go. */
const HOME_MARGIN = 1.15;
/**
 * An activity shorter than this share of home's frame width never moves the camera: it is
 * drawn with the step before, wherever it is (after a followed one, not along with it).
 */
const FOLLOW_MIN_WIDTHS = 0.15;
/** An activity starting at home this share of whose points lie outside its frame is followed. */
const LEAVES_SHARE = 0.4;
/** Following scrolls the map at this many frame widths a second, faster if the time is short… */
const FOLLOW_WIDTHS_PER_S = 0.6;
/** …but never faster than this: past it the camera follows wider instead. */
const FOLLOW_MAX_WIDTHS_PER_S = 1.5;
/** A followed activity gets at least this long. */
const FOLLOW_MIN_S = 0.4;
/** A month at home gets at least this long. */
const BATCH_MIN_S = 0.5;
/**
 * Seconds at least for a short activity away drawn after a followed one, in its step (see
 * `homeSteps`): long enough to see it drawn.
 */
const AFTER_MIN_S = 0.4;
/** A move between steps: at least this long, and longer the farther it goes. */
const MOVE_MIN_S = 0.3;
const MOVE_PER_WIDTH_S = 0.15;
const MOVE_PER_DOUBLING_S = 0.75;
const MOVE_MAX_S = 2.5;
/** Moves take at most this share of the time; past it every move is shortened alike. */
const MOVES_MAX_SHARE = 0.35;
/** Home plays the finest grouping that still gives each group at least this long. */
const HOME_GROUP_MIN_S = 1.5;
/** Frames over which a small step between two followed activities is blended, not cut. */
const BLEND_FRAMES = 6;
/** A move shorter than this share of the frame's width is no move: the next step starts. */
const NO_MOVE_WIDTHS = 0.05;
/** A move longer than this many frame widths zooms out on the way, to show where it goes. */
const ZOOM_OUT_WIDTHS = 1.5;
/** Seconds the head's path is smoothed over while followed. */
const FOLLOW_SMOOTHING_S = 0.25;
const LEAD_S = 0.4;
const HOLD_S = 2;
/**
 * The closest the camera gets to the base view: far, since a small home (a town a runner
 * knows) can sit in a year that reaches across a continent.
 */
const MAX_ZOOM = 1024;

/** A frame in normalised Web Mercator (world = 0..1). */
type Box = { x0: number; y0: number; x1: number; y1: number };
/** A point in normalised Web Mercator. */
type Point = { x: number; y: number };

/** What a step at home covers: a calendar month, week or day, or one activity. */
export type HomeGrouping = 'month' | 'week' | 'day' | 'activity';
/** The groupings home tries, the finest first. */
const HOME_GROUPINGS: readonly HomeGrouping[] = ['activity', 'day', 'week', 'month'];

/**
 * A selection whose activities start within this many days is short: home is drawn a week at
 * a time at the most, and a followed activity's headline is its day.
 */
const SHORT_SELECTION_DAYS = 31;

/** Midnight, local time, of the day `ms` falls in. */
function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Monday of the week `ms` falls in, at midnight, local time. */
function mondayOf(ms: number): Date {
  const d = new Date(ms);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d;
}

/** The group a start time falls in, for a grouping; `k` tells activities apart. */
function groupKey(startTime: number, k: number, grouping: HomeGrouping): string {
  const d = new Date(startTime);
  if (grouping === 'activity') return String(k);
  if (grouping === 'day') return d.toDateString();
  if (grouping === 'week') return mondayOf(startTime).toDateString();
  return `${d.getFullYear()}-${d.getMonth()}`;
}

/**
 * One step: a group of activities at home drawn together (a month, or finer when the year is
 * short), or one activity followed (the
 * first of `tracks`; the others are short ones drawn alongside, wherever they are).
 */
export type HomeStep = { kind: 'home'; tracks: number[] } | { kind: 'follow'; tracks: number[] };

const quantile = (sorted: Float64Array, q: number) =>
  sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))];

/**
 * What the plan needs of an activity, worked out once (see `shapeOf`): its points with a
 * position in normalized Web Mercator, its ends there, its first point's latitude and
 * longitude, and its length.
 */
type Shape = {
  xs: Float64Array;
  ys: Float64Array;
  ends: [Point, Point] | null;
  start: [lat: number, lon: number] | null;
  metres: number;
};

/**
 * Shapes by an activity's points. The same activities are planned again and again (the pacing
 * line, the preview, the video), so each is worked out once; it goes with its points, which a
 * selection keeps from one time to the next (see `selectTracks`).
 */
const shapes = new WeakMap<Float64Array, Shape>();

function shapeOf(track: Track): Shape {
  const known = shapes.get(track.points);
  if (known) return known;
  const p = track.points;
  let count = 0;
  for (let i = 0; i < p.length; i += STRIDE)
    if (Number.isFinite(p[i]) && Number.isFinite(p[i + 1])) count++;
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  let start: [number, number] | null = null;
  let n = 0;
  for (let i = 0; i < p.length; i += STRIDE) {
    if (!Number.isFinite(p[i]) || !Number.isFinite(p[i + 1])) continue;
    start ??= [p[i + 1], p[i]];
    xs[n] = mercatorX(p[i]);
    ys[n] = mercatorY(p[i + 1]);
    n++;
  }
  const ends: Shape['ends'] =
    count > 0
      ? [
          { x: xs[0], y: ys[0] },
          { x: xs[count - 1], y: ys[count - 1] },
        ]
      : null;
  const shape = { xs, ys, ends, start, metres: trackLengthM(track) };
  shapes.set(track.points, shape);
  return shape;
}

/** Points home's frame is worked out from at most: an even sample of them, which is enough. */
const BOX_SAMPLE = 100_000;

/**
 * The box around these tracks' points, `trim` of them left out on each side. Every point
 * counts alike, so the box follows where most of the distance goes; an even sample of them is
 * sorted, not all.
 */
function boxOf(tracks: Track[], trim: number): Box | null {
  const all = tracks.map(shapeOf);
  const total = all.reduce((sum, shape) => sum + shape.xs.length, 0);
  if (!total) return null;
  const step = Math.max(1, total / BOX_SAMPLE);
  const xs: number[] = [];
  const ys: number[] = [];
  let next = 0;
  let index = 0;
  for (const shape of all)
    for (let i = 0; i < shape.xs.length; i++, index++) {
      if (index < next) continue;
      xs.push(shape.xs[i]);
      ys.push(shape.ys[i]);
      next += step;
    }
  const sx = Float64Array.from(xs).sort();
  const sy = Float64Array.from(ys).sort();
  return {
    x0: quantile(sx, trim),
    x1: quantile(sx, 1 - trim),
    y0: quantile(sy, trim),
    y1: quantile(sy, 1 - trim),
  };
}

const inBox = (box: Box, p: Point) =>
  p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1;

/** The share of a track's points outside a box. */
function outsideShare(track: Track, box: Box): number {
  const { xs, ys } = shapeOf(track);
  let outside = 0;
  for (let i = 0; i < xs.length; i++)
    if (xs[i] < box.x0 || xs[i] > box.x1 || ys[i] < box.y0 || ys[i] > box.y1) outside++;
  return xs.length ? outside / xs.length : 0;
}

/** Whether an activity is virtual: its positions lie in a game's world, not where it was done. */
export const isVirtual = (track: Track) => track.sport.startsWith('virtual-');

/**
 * Home's frame: where the activities starting near home go, their farthest points left out.
 * Home is the start with the most distance starting within `HOME_RADIUS_M` of it. Virtual
 * activities play no part.
 */
function homeBoxOf(tracks: Track[]): Box | null {
  const real = tracks.filter((track) => !isVirtual(track) && shapeOf(track).start);
  if (!real.length) return null;
  const starts = real.map((track) => shapeOf(track).start!);
  const lengths = real.map((track) => shapeOf(track).metres);
  const near = (a: number, b: number) =>
    distanceM(starts[a][0], starts[a][1], starts[b][0], starts[b][1]) <= HOME_RADIUS_M;
  let home = 0;
  let homeM = -1;
  for (let a = 0; a < real.length; a++) {
    let m = 0;
    for (let b = 0; b < real.length; b++) if (near(a, b)) m += lengths[b];
    if (m > homeM) [home, homeM] = [a, m];
  }
  return boxOf(
    real.filter((_, k) => near(home, k)),
    HOME_TRIM,
  );
}

/** The box around every point of these tracks. */
function wholeBoxOf(tracks: Track[]): Box | null {
  let box: Box | null = null;
  for (const track of tracks) {
    const { xs, ys } = shapeOf(track);
    for (let i = 0; i < xs.length; i++) {
      box ??= { x0: xs[i], y0: ys[i], x1: xs[i], y1: ys[i] };
      box.x0 = Math.min(box.x0, xs[i]);
      box.x1 = Math.max(box.x1, xs[i]);
      box.y0 = Math.min(box.y0, ys[i]);
      box.y1 = Math.max(box.y1, ys[i]);
    }
  }
  return box;
}

/** The width a frame of this shape shows when it fits a box exactly, in Mercator units. */
function fitWidth(box: Box, width: number, height: number): number {
  const area = trackArea(width, height);
  return Math.max(box.x1 - box.x0, ((box.y1 - box.y0) * area.w) / area.h);
}

/**
 * The width home's frame shows, in Mercator units, for a frame of this shape: the box with a
 * margin, `closer` times closer (the camera zoom setting: 2 is twice as close).
 */
function frameWidth(box: Box, width: number, height: number, closer: number): number {
  return (fitWidth(box, width, height) * HOME_MARGIN) / closer;
}

/** Home's frame as the camera shows it: its middle, the width it shows, the frame's shape. */
function shownBox(box: Box, width: number, height: number, closer: number): Box {
  const area = trackArea(width, height);
  const w = frameWidth(box, width, height, closer);
  const h = (w * area.h) / area.w;
  const x = (box.x0 + box.x1) / 2;
  const y = (box.y0 + box.y1) / 2;
  return { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 };
}

/**
 * The steps the year plays, in date order: `home` is home's frame as shown, and activities
 * away shorter than `followMinM` metres do not move the camera. The tracks must be in date
 * order.
 */
export function homeSteps(
  tracks: Track[],
  home: Box | null,
  followMinM: number,
  grouping: HomeGrouping = 'month',
): HomeStep[] {
  const steps: HomeStep[] = [];
  let lastKey = '';
  tracks.forEach((track, k) => {
    const { ends, metres } = shapeOf(track);
    const stays =
      !!home && !!ends && inBox(home, ends[0]) && outsideShare(track, home) < LEAVES_SHARE;
    // A short or virtual one away is not worth a move: drawn with the step before (or, first
    // of all, with home), wherever it is; after a followed one, once that one is drawn.
    if (!stays && (isVirtual(track) || metres < followMinM)) {
      if (steps.length) steps[steps.length - 1].tracks.push(k);
      else steps.push({ kind: 'home', tracks: [k] });
      return;
    }
    if (!stays) {
      steps.push({ kind: 'follow', tracks: [k] });
      lastKey = '';
      return;
    }
    const key = groupKey(track.startTime, k, grouping);
    if (key !== lastKey) steps.push({ kind: 'home', tracks: [] });
    steps[steps.length - 1].tracks.push(k);
    lastKey = key;
  });
  return steps;
}

/** Where the camera looks when a step starts and when it ends. */
function stepEnds(step: HomeStep, tracks: Track[], home: Box): [Point, Point] {
  const middle = { x: (home.x0 + home.x1) / 2, y: (home.y0 + home.y1) / 2 };
  if (step.kind === 'home') return [middle, middle];
  return shapeOf(tracks[step.tracks[0]]).ends ?? [middle, middle];
}

/** How long the camera takes to move between two points, in seconds; 0: no move. */
function moveSeconds(a: Point, b: Point, width: number): number {
  return widthsSeconds(Math.hypot(a.x - b.x, a.y - b.y) / width);
}

/** How long the camera takes to move this many frame widths, in seconds; 0: no move. */
function widthsSeconds(widths: number): number {
  if (widths < NO_MOVE_WIDTHS) return 0;
  // A short hop quickly; a far jump longer the farther, but less than in proportion, so it
  // stays easy to follow.
  if (widths <= 1) return MOVE_MIN_S + MOVE_PER_WIDTH_S * widths;
  return Math.min(
    MOVE_MAX_S,
    MOVE_MIN_S + MOVE_PER_WIDTH_S + MOVE_PER_DOUBLING_S * Math.log2(widths),
  );
}

/**
 * How long the pull back to the whole map at the end takes, in seconds: as long as a move as
 * many frame widths as the whole map is `wider` than home's frame, or as the `away` frame
 * widths its middle is from where the camera is, if more; 0 when the camera already shows it.
 */
function pullBackSeconds(wider: number, away: number): number {
  return widthsSeconds(Math.max(wider - 1 < NO_MOVE_WIDTHS ? 0 : wider, away));
}

export type HomePlan = {
  timeline: Timeline;
  steps: HomeStep[];
  /** Home's frame, which sets the zoom; null when no activity has a position. */
  home: Box | null;
  /** How much closer than home's frame the camera is (the camera zoom setting). */
  closer: number;
  /** How much wider than home the camera follows: 1, unless the pace would race. */
  followWider: number;
  /** What a step at home covers. */
  grouping: HomeGrouping;
  note: string;
};

/** The year, step by step, in `duration` seconds, for a frame of this size. */
export function homePlan(
  tracks: Track[],
  duration: number,
  width: number,
  height: number,
  closer = 1,
): HomePlan {
  const home = homeBoxOf(tracks);
  const frameW = home ? frameWidth(home, width, height, closer) : 1;
  // Metres per Mercator unit at home's latitude, for the scrolling pace.
  const homeLat = home ? Math.atan(Math.sinh(Math.PI * (1 - (home.y0 + home.y1)))) : 0;
  const metresPerUnit = 40075016.686 * Math.cos(homeLat);
  const frameM = frameW * metresPerUnit;
  // Whether an activity stays at home is judged on the frame as shown (margin, shape, zoom).
  const shown = home ? shownBox(home, width, height, closer) : null;
  const lengths = tracks.map((track) => shapeOf(track).metres);
  const build = Math.max(1, duration - LEAD_S - HOLD_S);
  // Home a month at a time, or finer when that leaves each group long enough: the time home
  // gets is what following and moving leave (estimated at the slowest pace).
  const byMonth = homeSteps(tracks, shown, FOLLOW_MIN_WIDTHS * frameM);
  const followEstimate = byMonth.reduce(
    (sum, s) =>
      s.kind === 'follow'
        ? sum + Math.max(FOLLOW_MIN_S, lengths[s.tracks[0]] / (FOLLOW_WIDTHS_PER_S * frameM))
        : sum,
    0,
  );
  const movesEstimate = home
    ? Math.min(
        build * MOVES_MAX_SHARE,
        byMonth.reduce(
          (sum, step, i) =>
            i === 0
              ? sum
              : sum +
                moveSeconds(
                  stepEnds(byMonth[i - 1], tracks, home)[1],
                  stepEnds(step, tracks, home)[0],
                  frameW,
                ),
          0,
        ),
      )
    : 0;
  const homeTime = Math.max(build * 0.2, build - movesEstimate - followEstimate);
  const homeTracks = byMonth.flatMap((s) => (s.kind === 'home' ? s.tracks : []));
  // A short selection is never drawn a month at a time: a week is the coarsest, so the
  // headline can tell the weeks apart.
  const short =
    tracks.length > 0 &&
    tracks[tracks.length - 1].startTime - tracks[0].startTime <= SHORT_SELECTION_DAYS * 86_400_000;
  const coarsest: HomeGrouping = short ? 'week' : 'month';
  const groupings = HOME_GROUPINGS.slice(0, HOME_GROUPINGS.indexOf(coarsest) + 1);
  const grouping =
    groupings.find((g) => {
      const groups = new Set(homeTracks.map((k) => groupKey(tracks[k].startTime, k, g))).size;
      return groups > 0 && homeTime / groups >= HOME_GROUP_MIN_S;
    }) ?? coarsest;
  const steps =
    grouping === 'month' ? byMonth : homeSteps(tracks, shown, FOLLOW_MIN_WIDTHS * frameM, grouping);

  // The moves before each step (and the pull back to the whole map at the end).
  const moves = steps.map((step, i) => {
    if (!home || i === 0) return 0;
    const from = stepEnds(steps[i - 1], tracks, home)[1];
    const to = stepEnds(step, tracks, home)[0];
    return moveSeconds(from, to, frameW);
  });
  // The whole map is what the video's base view frames: every activity with a real position.
  const whole = wholeBoxOf(tracks.filter((track) => !isVirtual(track)));
  const lastEnd = home && steps.length ? stepEnds(steps[steps.length - 1], tracks, home)[1] : null;
  const pullBack =
    whole && lastEnd
      ? pullBackSeconds(
          fitWidth(whole, width, height) / frameW,
          Math.hypot(lastEnd.x - (whole.x0 + whole.x1) / 2, lastEnd.y - (whole.y0 + whole.y1) / 2) /
            frameW,
        )
      : 0;
  // Many far trips can leave little time for anything else: past a share, every move is
  // shortened alike (never below the shortest move).
  const allMoves = moves.reduce((a, b) => a + b, 0) + pullBack;
  const squeeze = allMoves > build * MOVES_MAX_SHARE ? (build * MOVES_MAX_SHARE) / allMoves : 1;
  moves.forEach((m, i) => {
    if (m > 0) moves[i] = Math.max(MOVE_MIN_S, m * squeeze);
  });
  const moving =
    moves.reduce((a, b) => a + b, 0) + Math.max(pullBack * squeeze, pullBack && MOVE_MIN_S);

  // Following at a steady pace, faster when the time would not do; the months at home share
  // the rest by the square root of their distance.
  const followed = steps.filter((s) => s.kind === 'follow');
  const months = steps.filter((s) => s.kind === 'home');
  const followM = followed.reduce((sum, s) => sum + lengths[s.tracks[0]], 0);
  const forFollowing = Math.max(
    followed.length * FOLLOW_MIN_S,
    build - moving - months.length * BATCH_MIN_S * 2,
  );
  const pace = Math.max(FOLLOW_WIDTHS_PER_S * frameM, followM / Math.max(1e-6, forFollowing));
  const followS = (k: number) => Math.max(FOLLOW_MIN_S, lengths[k] / pace);
  const followWider = Math.max(1, pace / frameM / FOLLOW_MAX_WIDTHS_PER_S);
  // A followed step's short activities away that start in sight of where it ends (within half
  // the frame) are drawn one after another once it is, at the same pace, while the camera stays
  // there. The others, out of sight, are drawn along with it, as they are not worth waiting
  // for: elsewhere, or virtual, in a game's world.
  const afterS = (k: number) => Math.max(AFTER_MIN_S, lengths[k] / pace);
  const after = (step: HomeStep) => {
    const end = shapeOf(tracks[step.tracks[0]]).ends?.[1];
    return step.tracks.slice(1).filter((k) => {
      const start = shapeOf(tracks[k]).ends?.[0];
      if (!end || !start || isVirtual(tracks[k])) return false;
      return Math.hypot(start.x - end.x, start.y - end.y) <= (frameW * followWider) / 2;
    });
  };
  const followStepS = (step: HomeStep) =>
    followS(step.tracks[0]) + after(step).reduce((sum, k) => sum + afterS(k), 0);
  const followTotal = followed.reduce((sum, s) => sum + followStepS(s), 0);
  const forMonths = Math.max(months.length * BATCH_MIN_S, build - moving - followTotal);
  const shares = months.map((s) =>
    Math.sqrt(
      Math.max(
        1000,
        s.tracks.reduce((a, k) => a + lengths[k], 0),
      ),
    ),
  );
  const raised = shares.map((s) =>
    Math.max(BATCH_MIN_S, (forMonths * s) / shares.reduce((a, b) => a + b, 0)),
  );
  const fit =
    forMonths /
    Math.max(
      1e-6,
      raised.reduce((a, b) => a + b, 0),
    );

  // With very much to show, the shortest steps and moves can still add up to more than the
  // time there is: then all of them shrink alike, so the video ends on time.
  const stepLengths = steps.map((step) =>
    step.kind === 'follow' ? followStepS(step) : raised[months.indexOf(step)] * fit,
  );
  const needed = stepLengths.reduce((a, b) => a + b, 0) + moving;
  const shrink = needed > build ? build / needed : 1;
  moves.forEach((m, i) => (moves[i] = m * shrink));

  const windows: TimelineEntry[] = tracks.map(() => ({ start: LEAD_S, duration: build }));
  const starts: number[] = [];
  let cursor = LEAD_S;
  steps.forEach((step, i) => {
    cursor += moves[i];
    const length = stepLengths[i] * shrink;
    for (const k of step.tracks) windows[k] = { start: cursor, duration: length };
    if (step.kind === 'follow') {
      let start = cursor;
      for (const k of [step.tracks[0], ...after(step)]) {
        const seconds = (k === step.tracks[0] ? followS(k) : afterS(k)) * shrink;
        windows[k] = { start, duration: seconds };
        start += seconds;
      }
    }
    starts.push(cursor);
    cursor += length;
  });

  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  const timeline: Timeline = {
    mode: 'chronological',
    duration,
    windows,
    progress: (k, t) => clamp01((t - windows[k].start) / windows[k].duration),
    label: (t, format: DateFormat) => {
      let i = 0;
      while (i + 1 < steps.length && starts[i + 1] - moves[i + 1] <= t) i++;
      // The headline keeps home's unit throughout, followed activities too (the month a trip
      // is in, not its days), except in a short selection, where a followed activity shows
      // its own day.
      const first = tracks[steps[i].tracks[0]].startTime;
      if (grouping === 'day' || grouping === 'activity') return dayText(first, format);
      if (short && steps[i].kind === 'follow') return dayText(first, format);
      if (grouping === 'month') return monthText(first, format);
      // A week, cut to the days of the selection at its ends.
      const monday = mondayOf(first);
      const sunday = new Date(monday);
      sunday.setDate(sunday.getDate() + 6);
      return dateSpan(
        Math.max(monday.getTime(), startOfDay(tracks[0].startTime)),
        Math.min(sunday.getTime(), startOfDay(tracks[tracks.length - 1].startTime)),
        format,
      );
    },
  };
  return {
    timeline,
    steps,
    home,
    closer,
    followWider,
    grouping,
    note:
      `${months.length} ${grouping === 'activity' ? 'activities' : `${grouping}s`} at home, ${followed.length} followed at ` +
      `${(pace / frameM / followWider).toFixed(2)} frame widths a second` +
      (followWider > 1 ? ` (${followWider.toFixed(2)}x wider)` : '') +
      `, ${moving.toFixed(1)} s of moves`,
  };
}

/**
 * `src` smoothed with a Gaussian of standard deviation `sigma` samples, keeping its ends: past
 * each end the path is mirrored through it, so steady motion stays exactly as it is and the
 * smoothed path starts and ends where the raw one does.
 */
function smoothKeepingEnds(src: Float64Array, sigma: number): Float64Array {
  const n = src.length;
  const radius = Math.ceil(3 * sigma);
  const kernel = Array.from({ length: 2 * radius + 1 }, (_, j) =>
    Math.exp(-((j - radius) ** 2) / (2 * sigma * sigma)),
  );
  const sum = kernel.reduce((a, b) => a + b, 0);
  const at = (i: number) => {
    if (i < 0) return 2 * src[0] - src[Math.min(n - 1, -i)];
    if (i > n - 1) return 2 * src[n - 1] - src[Math.max(0, 2 * (n - 1) - i)];
    return src[i];
  };
  return src.map((_, f) => {
    let v = 0;
    for (let j = -radius; j <= radius; j++) v += kernel[j + radius] * at(f + j);
    return v / sum;
  });
}

const smoothstep = (s: number) => s * s * (3 - 2 * s);

/**
 * The camera, at home's zoom all along (followed activities a little wider if the pace would
 * race): home's middle while a month plays there, a followed
 * activity's head while it is drawn, and in the time before each step a move from where the
 * last one left it to where the next one starts. At the end it pulls back to the whole map.
 */
export function homeCamera(tracks: Track[], plan: HomePlan, view: View, fps: number): CameraPath {
  const { timeline, steps, home } = plan;
  const frames = Math.round(timeline.duration * fps);
  const area = trackArea(view.width, view.height);
  const midX = area.x + area.w / 2;
  const midY = area.y + area.h / 2;
  const toView = (p: Point) => ({
    x: p.x * view.scale + view.offX,
    y: p.y * view.scale + view.offY,
  });
  const homeBox = home ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
  const homeMiddle = toView({ x: (homeBox.x0 + homeBox.x1) / 2, y: (homeBox.y0 + homeBox.y1) / 2 });
  const zoom0 = home
    ? Math.min(
        MAX_ZOOM,
        Math.max(
          1,
          area.w / (frameWidth(homeBox, view.width, view.height, plan.closer) * view.scale),
        ),
      )
    : 1;
  const widthPx = area.w / zoom0;
  // Followed activities at home's zoom, or a little wider when the pace would race.
  const homeZoom = Math.log(zoom0);
  const followZoom = Math.log(Math.max(1, zoom0 / plan.followWider));

  // Where the camera looks on each frame, in base-view pixels, its zoom (as a logarithm), and
  // how far it zooms out on the way between two places.
  const cx = new Float64Array(frames).fill(homeMiddle.x);
  const cy = new Float64Array(frames).fill(homeMiddle.y);
  const lz = new Float64Array(frames).fill(homeZoom);
  const out = new Float64Array(frames);
  const windows = timeline.windows!;
  let last = homeMiddle;
  let lastZoom = homeZoom;
  const move = (
    from: { x: number; y: number },
    to: { x: number; y: number },
    fromZoom: number,
    toZoom: number,
    f0: number,
    f1: number,
  ) => {
    const widths =
      Math.hypot(to.x - from.x, to.y - from.y) / (area.w / Math.exp(Math.min(fromZoom, toZoom)));
    const depth = widths > ZOOM_OUT_WIDTHS ? Math.log(widths * 1.2) : 0;
    for (let f = Math.max(0, f0); f < Math.min(frames, f1); f++) {
      const s = f1 > f0 ? (f - f0) / (f1 - f0) : 1;
      const e = smoothstep(s);
      cx[f] = from.x + (to.x - from.x) * e;
      cy[f] = from.y + (to.y - from.y) * e;
      lz[f] = fromZoom + (toZoom - fromZoom) * e;
      out[f] = depth * Math.sin(Math.PI * s);
    }
  };
  let previousEnd = 0;
  for (const step of steps) {
    const window = windows[step.tracks[0]];
    const f0 = Math.round(window.start * fps);
    const f1 = Math.round((window.start + window.duration) * fps);
    if (step.kind === 'home') {
      move(last, homeMiddle, lastZoom, homeZoom, previousEnd, f0);
      for (let f = f0; f < Math.min(frames, f1); f++) {
        cx[f] = homeMiddle.x;
        cy[f] = homeMiddle.y;
        lz[f] = homeZoom;
      }
      last = homeMiddle;
      lastZoom = homeZoom;
    } else {
      // The head on each frame of its window, smoothed, held at its ends.
      const k = step.tracks[0];
      const tr = projectTrack(tracks[k], view, 0.5);
      const n = Math.max(1, f1 - f0);
      const hx = new Float64Array(n);
      const hy = new Float64Array(n);
      let idx = 0;
      for (let j = 0; j < n; j++) {
        const progress = timeline.progress(k, (f0 + j) / fps);
        while (idx + 1 < tr.count && tr.u[idx + 1] <= progress) idx++;
        const i2 = Math.min(idx + 1, tr.count - 1);
        const span = tr.u[i2] - tr.u[idx];
        const a = span > 0 ? Math.min(1, Math.max(0, (progress - tr.u[idx]) / span)) : 0;
        hx[j] = tr.xy[idx * 2] + a * (tr.xy[i2 * 2] - tr.xy[idx * 2]);
        hy[j] = tr.xy[idx * 2 + 1] + a * (tr.xy[i2 * 2 + 1] - tr.xy[idx * 2 + 1]);
      }
      const sigma = Math.max(1, FOLLOW_SMOOTHING_S * fps);
      const sx = smoothKeepingEnds(hx, sigma);
      const sy = smoothKeepingEnds(hy, sigma);
      const start = { x: sx[0], y: sy[0] };
      const moved = previousEnd < f0;
      move(last, start, lastZoom, followZoom, previousEnd, f0);
      for (let j = 0; j < n && f0 + j < frames; j++) {
        // Straight on from the step before (no move): the leftover gap blended, not cut.
        const blend = moved || j >= BLEND_FRAMES ? 1 : smoothstep((j + 1) / (BLEND_FRAMES + 1));
        cx[f0 + j] = last.x + (sx[j] - last.x) * blend;
        cy[f0 + j] = last.y + (sy[j] - last.y) * blend;
        lz[f0 + j] = lastZoom + (followZoom - lastZoom) * blend;
      }
      last = { x: sx[n - 1], y: sy[n - 1] };
      lastZoom = followZoom;
    }
    // Where the step ends: held while its short activities away are drawn after the followed one.
    const ends = step.tracks.map((k) => Math.round((windows[k].start + windows[k].duration) * fps));
    const stepEnd = Math.max(f1, ...ends);
    for (let f = f1; f < Math.min(frames, stepEnd); f++) {
      cx[f] = last.x;
      cy[f] = last.y;
      lz[f] = lastZoom;
    }
    previousEnd = stepEnd;
  }
  // The end: out to the whole map (the base view, every activity in it), then hold; there at
  // least half a second before the end, however short the time left. Timed as the plan
  // timed it: from home's zoom.
  const whole = { x: midX, y: midY };
  const outFrames = Math.max(
    0,
    Math.min(
      Math.round(
        pullBackSeconds(zoom0, Math.hypot(last.x - whole.x, last.y - whole.y) / widthPx) * fps,
      ),
      frames - previousEnd - Math.round(0.5 * fps),
    ),
  );
  move(last, whole, lastZoom, 0, previousEnd, previousEnd + outFrames);
  for (let f = previousEnd + outFrames; f < frames; f++) {
    cx[f] = whole.x;
    cy[f] = whole.y;
    lz[f] = 0;
  }

  const zoom = new Float32Array(frames);
  const tx = new Float32Array(frames);
  const ty = new Float32Array(frames);
  let maxZoom = 1;
  for (let f = 0; f < frames; f++) {
    const z = Math.max(1, Math.exp(lz[f] - out[f]));
    zoom[f] = z;
    tx[f] = midX - cx[f] * z;
    ty[f] = midY - cy[f] * z;
    maxZoom = Math.max(maxZoom, z);
  }
  return { zoom, tx, ty, maxZoom };
}
