// Choosing the activities a replay shows, and cleaning their tracks.

import type { RenderSettings } from '../replay/settings.ts';
import { cleanTrack, paceByDistance, trackLengthM, trimEdgeJumps } from './clean.ts';
import { distanceFrom } from './places.ts';
import { trimEndpoints } from './trim.ts';
import { pointCount, type Track } from './types.ts';

/** A track shorter than this on the map is left out: it is invisible at any useful zoom. */
export const MIN_LENGTH_M = 200;

/**
 * Whether the settings include activities of this sport: every sport when none is named.
 * That includes virtual activities, whose positions lie in a game's world (some at real
 * cities, some in the ocean), which can widen the map to the whole world.
 */
export function sportIncluded(settings: Pick<RenderSettings, 'sports'>, sport: string): boolean {
  return settings.sports ? settings.sports.includes(sport) : true;
}

/** Why a selection has no tracks. */
export type SelectionProblem =
  'nothing-matches' | 'nothing-near' | 'nothing-usable' | 'nothing-after-trim';

/** What the place filters ask for, in words, e.g. "starts near the chosen place". */
export function nearPlacesText(settings: Pick<RenderSettings, 'startNear' | 'endNear'>): string {
  if (settings.startNear && settings.endNear) return 'starts and ends near the chosen places';
  return settings.startNear ? 'starts near the chosen place' : 'ends near the chosen place';
}

/** The activities the settings choose, before their tracks are cleaned. */
export type Match = {
  /** The activities that pass every filter, in the order they were given. */
  kept: Track[];
  /** Why nothing is kept; null when something is. */
  problem: 'nothing-matches' | 'nothing-near' | null;
  /** The activities of the chosen ids, sports and period, before the place filters. */
  matched: Track[];
  /**
   * The matched activities the place filters left out, with how far from the start place
   * they start and from the end place they end, in meters, where that was the reason.
   */
  farAway: { track: Track; startsAwayM: number | null; endsAwayM: number | null }[];
};

/** The tracks a replay shows, and what happened to the activities on the way there. */
export type Selection = Omit<Match, 'kept' | 'problem'> & {
  /** The cleaned tracks, in date order. Empty when `problem` is set. */
  tracks: Track[];
  /** Why there are no tracks; null when there are. */
  problem: SelectionProblem | null;
  /** How many matched activities the place filters kept. */
  nearPlaces: number;
  /** Activities that lost points at the start or the end to a GPS jump, and how many. */
  trimmed: { track: Track; start: number; end: number }[];
  /** Activities left out for being shorter than `MIN_LENGTH_M`. */
  tooShort: Track[];
  /** Otherwise usable routes left out after applying the privacy radius. */
  privacyOmitted: number;
  /** Points of the kept activities before cleaning, and of the tracks after it. */
  rawPoints: number;
  keptPoints: number;
};

/**
 * The activities the settings choose: the activity ids, sports and period, then the place
 * filters (starts near, ends near). Quick, because tracks are not cleaned; `selectTracks` does that.
 */
export function matchActivities(activities: Track[], settings: RenderSettings): Match {
  const from = settings.from ?? -Infinity;
  const to = settings.to ?? Infinity;
  const ids = settings.activities ? new Set(settings.activities) : null;
  let matched = activities.filter(
    (t) =>
      (ids === null || ids.has(t.id)) &&
      sportIncluded(settings, t.sport) &&
      t.startTime >= from &&
      t.startTime < to,
  );
  if (settings.minDistanceKm !== null || settings.maxDistanceKm !== null) {
    const min = settings.minDistanceKm ?? 0;
    const max = settings.maxDistanceKm ?? Infinity;
    matched = matched.filter((track) => {
      const km = trackLengthM(track) / 1000;
      return km >= min && km <= max;
    });
  }
  const match: Match = { kept: matched, problem: null, matched, farAway: [] };
  if (matched.length === 0) return { ...match, kept: [], problem: 'nothing-matches' };

  const { startNear, endNear } = settings;
  if (!startNear && !endNear) return match;
  match.kept = [];
  for (const track of matched) {
    const starts = startNear ? distanceFrom(track, 'start', startNear.place) : 0;
    const ends = endNear ? distanceFrom(track, 'end', endNear.place) : 0;
    const startsAway = startNear !== null && starts > startNear.radius;
    const endsAway = endNear !== null && ends > endNear.radius;
    if (!startsAway && !endsAway) match.kept.push(track);
    else
      match.farAway.push({
        track,
        startsAwayM: startsAway ? starts : null,
        endsAwayM: endsAway ? ends : null,
      });
  }
  if (match.kept.length === 0) match.problem = 'nothing-near';
  return match;
}

/** What cleaning an activity gives: where its edges were trimmed, and the cleaned track. */
type Cleaned = {
  start: number;
  end: number;
  /** The cleaned points and their sensor values; null when too little was left. */
  kept: Pick<Track, 'points' | 'sensors'> | null;
  elapsedSeconds: number;
};

/**
 * Each activity cleaned, kept with it. Cleaning depends on its points alone, and the same
 * activities are selected again and again (every preview, plan and video). Only what comes of
 * the points is kept: the name and the rest are read from the activity each time.
 */
const cleanings = new WeakMap<Track, Cleaned>();

function cleaningOf(activity: Track): Cleaned {
  const known = cleanings.get(activity);
  if (known) return known;
  const trim = trimEdgeJumps(activity);
  const raw = trim.track.points;
  const c = cleanTrack(trim.track, { edgeJumpM: 0 });
  const cleaned: Cleaned = {
    start: trim.start,
    end: trim.end,
    kept: c && { points: c.points, sensors: c.sensors },
    elapsedSeconds: raw[raw.length - 1],
  };
  cleanings.set(activity, cleaned);
  return cleaned;
}

/**
 * Picks the activities the settings ask for (see `matchActivities`), cleans their tracks
 * and applies the pace setting.
 */
export function selectTracks(activities: Track[], settings: RenderSettings): Selection {
  const { kept, problem, ...match } = matchActivities(activities, settings);
  const selection: Selection = {
    ...match,
    tracks: [],
    problem,
    nearPlaces: kept.length,
    trimmed: [],
    tooShort: [],
    privacyOmitted: 0,
    rawPoints: 0,
    keptPoints: 0,
  };
  if (problem) return selection;

  selection.rawPoints = kept.reduce((n, t) => n + pointCount(t), 0);
  const original = settings.trimRadius ? new Map(kept.map((t) => [t.id, t])) : undefined;
  const cleaned: Track[] = [];
  for (const t of kept) {
    const c = cleaningOf(t);
    if (c.start || c.end) selection.trimmed.push({ track: t, start: c.start, end: c.end });
    // Cleaning shortens long pauses; the time in total keeps them.
    if (c.kept) cleaned.push({ ...t, ...c.kept, elapsedSeconds: c.elapsedSeconds });
  }
  cleaned.sort((a, b) => a.startTime - b.startTime);
  for (const t of cleaned.filter((c) => trackLengthM(c) < MIN_LENGTH_M)) {
    selection.tooShort.push(t);
    cleaned.splice(cleaned.indexOf(t), 1);
  }
  if (cleaned.length === 0) return { ...selection, problem: 'nothing-usable' };

  const tracks = settings.trimRadius
    ? cleaned.flatMap((track) => {
        const visible = trimEndpoints(track, settings.trimRadius, original?.get(track.id));
        return visible && trackLengthM(visible) >= MIN_LENGTH_M ? [visible] : [];
      })
    : cleaned;
  selection.privacyOmitted = cleaned.length - tracks.length;
  if (tracks.length === 0) return { ...selection, problem: 'nothing-after-trim' };
  if (settings.pace === 'distance')
    for (let i = 0; i < tracks.length; i++) tracks[i] = paceByDistance(tracks[i]);

  selection.tracks = tracks;
  selection.keptPoints = tracks.reduce((n, t) => n + pointCount(t), 0);
  return selection;
}
