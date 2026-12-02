import { describe, expect, it } from 'vitest';
import { secondsUntilPlayable, waitText } from '../src/watch-early.ts';

describe('secondsUntilPlayable', () => {
  it('plays at once when the video is made faster than it plays', () => {
    expect(secondsUntilPlayable({ made: 3, total: 60, pace: 1.5 })).toBe(0);
  });

  it('waits until the rest can be made before playback gets there', () => {
    // Half speed: half of the 60 s (and a margin) made first: 33 s, 23 to go at 0.5 a second.
    expect(secondsUntilPlayable({ made: 10, total: 60, pace: 0.5 })).toBeCloseTo(46);
    expect(secondsUntilPlayable({ made: 33, total: 60, pace: 0.5 })).toBe(0);
  });

  it('resumes from where playback caught up once the rest can play through', () => {
    // At 40 of 60 s, half speed: 10 s of the 20 left (and a margin) ahead, so 53 s made.
    expect(secondsUntilPlayable({ made: 45, total: 60, pace: 0.5, played: 40 })).toBeCloseTo(16);
    expect(secondsUntilPlayable({ made: 53, total: 60, pace: 0.5, played: 40 })).toBe(0);
  });

  it('waits for the whole video when it is made very slowly, and knows nothing without a pace', () => {
    expect(secondsUntilPlayable({ made: 0, total: 20, pace: 0.05 })).toBeCloseTo(400);
    expect(secondsUntilPlayable({ made: 5, total: 20, pace: 0 })).toBe(Infinity);
  });
});

describe('waitText', () => {
  it('rounds the wait so it does not flicker', () => {
    expect(waitText(2)).toBe('about 5 s');
    expect(waitText(41)).toBe('about 45 s');
    expect(waitText(130)).toBe('about 2 min');
  });
});
