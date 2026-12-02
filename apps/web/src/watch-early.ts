// When a video still being made can play on: once the rest will be made before playback gets
// there, at the pace it is made. Played on from second p, the video reaches its second x after
// x - p seconds; made at `pace` seconds of video a second, the second x is there after
// (x - made) / pace. Playback never catches up when made >= p + (total - p) * (1 - pace). The
// same rule starts it (p = 0) and resumes it after it caught up anyway (the pace dropped).

/** Seconds of video kept ahead of playback: a piece is about 2 s, and the pace can change. */
const MARGIN_S = 3;
/**
 * The share of the measured pace counted on at first: the pace changes along a video (a
 * followed route costs more), so it starts later than the pace so far would allow…
 */
export const START_TRUST = 0.7;
/** …and counts on this share less again each time playback caught up anyway. */
export const TRUST_AFTER_WAIT = 0.8;

export type Making = {
  /** Seconds of video made so far. */
  made: number;
  /** Seconds of video in all. */
  total: number;
  /** Seconds of video made per second of waiting. */
  pace: number;
  /** Where playback is, in seconds of video; 0 before it starts. */
  played?: number;
};

/** Seconds until the video can play through without waiting: 0 now, Infinity when not known. */
export function secondsUntilPlayable({ made, total, pace, played = 0 }: Making): number {
  if (!(pace > 0)) return Infinity;
  const left = total - played;
  const needed = played + Math.min(left, Math.max(0, left * (1 - pace)) + MARGIN_S);
  return made >= needed ? 0 : (needed - made) / pace;
}

/** The wait in words, rounded so it does not flicker: "about 40 s", "about 2 min". */
export function waitText(seconds: number): string {
  if (seconds < 60) return `about ${Math.max(5, Math.ceil(seconds / 5) * 5)} s`;
  return `about ${Math.round(seconds / 60)} min`;
}
