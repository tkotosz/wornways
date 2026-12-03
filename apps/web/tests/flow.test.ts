import { describe, expect, it } from 'vitest';
import { afterSource } from '../src/flow.ts';

describe('after a source is picked', () => {
  it('connects Strava and Ride with GPS first, unless they are connected', () => {
    expect(afterSource('strava', { connected: false, files: 3 })).toBe('connect');
    expect(afterSource('rwgps', { connected: false, files: 0 })).toBe('connect');
    expect(afterSource('strava', { connected: true, files: 0 })).toBe('activities');
    expect(afterSource('rwgps', { connected: true, files: 0 })).toBe('activities');
  });

  it('asks for files only while the files source has none', () => {
    expect(afterSource('files', { connected: false, files: 0 })).toBe('store');
    expect(afterSource('files', { connected: false, files: 2 })).toBe('activities');
  });

  it('goes straight to the activities of the demo', () => {
    expect(afterSource('demo', { connected: false, files: 0 })).toBe('activities');
  });
});
