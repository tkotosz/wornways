import { describe, expect, it } from 'vitest';
import { AHEAD_S, canPlay } from '../src/watch-early.ts';

describe('canPlay', () => {
  it('starts with a few seconds made, however long the video is', () => {
    expect(canPlay({ made: AHEAD_S - 0.1, total: 60 })).toBe(false);
    expect(canPlay({ made: AHEAD_S, total: 60 })).toBe(true);
    expect(canPlay({ made: AHEAD_S, total: 6 })).toBe(true);
  });

  it('goes on with as much ahead of where playback caught up', () => {
    expect(canPlay({ made: 40, total: 60, played: 40 })).toBe(false);
    expect(canPlay({ made: 40 + AHEAD_S, total: 60, played: 40 })).toBe(true);
  });

  it('needs no more than what is left', () => {
    expect(canPlay({ made: 59, total: 60, played: 58 })).toBe(false);
    expect(canPlay({ made: 60, total: 60, played: 58 })).toBe(true);
  });

  it('waits while nothing is known of the video yet', () => {
    expect(canPlay({ made: 0, total: 0 })).toBe(false);
  });
});
