// When a video still being made can play on, as a video that is still loading does: with a few
// seconds of it ahead of playback, or all that is left. Made slower than it plays, playback
// catches up now and then, and pauses until there is as much ahead again.

/**
 * Seconds of video ahead of playback before it plays: enough for a pause to be worth ending.
 * The video comes in pieces of about 2 s, so a little less than this is there to play.
 */
export const AHEAD_S = 5;

export type Making = {
  /** Seconds of video made so far. */
  made: number;
  /** Seconds of video in all. */
  total: number;
  /** Where playback is, in seconds of video; 0 before it starts. */
  played?: number;
};

/** Whether enough is made for the video to play from where it is. */
export function canPlay({ made, total, played = 0 }: Making): boolean {
  return total > 0 && made >= Math.min(total, played + AHEAD_S);
}
