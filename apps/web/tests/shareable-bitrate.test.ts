import { describe, expect, it } from 'vitest';
import { SHARE_LIMIT_BYTES, SHARE_TARGET_BYTES } from '../src/share-limit.ts';
import { shareableBitrate } from '../src/worker/video.ts';

describe('shareableBitrate', () => {
  it('keeps the full bitrate for a video that fits', () => {
    expect(shareableBitrate(8_000_000, 30)).toBe(8_000_000);
    expect(shareableBitrate(8_000_000, 45)).toBe(8_000_000);
  });

  it('lowers it for a long video, to the size aimed for', () => {
    const bitrate = shareableBitrate(8_000_000, 68);
    expect(bitrate).toBeLessThan(8_000_000);
    expect((bitrate * 68) / 8).toBeLessThanOrEqual(SHARE_TARGET_BYTES);
  });

  it('aims below the share limit', () => {
    expect(SHARE_TARGET_BYTES).toBeLessThan(SHARE_LIMIT_BYTES * 0.9);
  });
});
