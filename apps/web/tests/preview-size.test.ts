import { describe, expect, it } from 'vitest';
import { previewLongSide } from '../src/preview-size.ts';

describe('the preview size', () => {
  it('is the smallest step that covers the shown size on the screen', () => {
    expect(previewLongSide(300, 1)).toBe(480);
    expect(previewLongSide(480, 1)).toBe(480);
    expect(previewLongSide(481, 1)).toBe(720);
    // A phone: 700 CSS pixels at 2.6 device pixels each.
    expect(previewLongSide(700, 2.6)).toBe(1920);
  });

  it('stops at the largest step', () => {
    expect(previewLongSide(1500, 2)).toBe(1920);
  });
});
