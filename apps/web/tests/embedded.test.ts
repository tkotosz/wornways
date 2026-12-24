import { describe, expect, it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { filterSettings, onlyActivity } from '../src/choice.ts';
import { listedActivity, trackFromFile } from '../src/worker/host-activity.ts';

const activity = {
  id: '7',
  name: 'Lake loop',
  sport: 'gravel_cycling',
  startTime: Date.UTC(2026, 4, 2, 8),
  distanceM: 12_000,
  version: '1',
};
const gpx = `<gpx><trk><name>From the watch</name><trkseg>${[0, 1, 2]
  .map(
    (i) =>
      `<trkpt lat="${46 + i / 1000}" lon="17"><ele>100</ele><time>2026-05-02T08:0${i}:00Z</time></trkpt>`,
  )
  .join('')}</trkseg></trk></gpx>`;
const buffer = (bytes: Uint8Array) => Uint8Array.from(bytes).buffer;

describe("the host's activities", () => {
  it('read Garmin names of sports, and ones it does not know as they are', () => {
    expect(listedActivity(activity).summary.sport).toBe('gravel-ride');
    expect(listedActivity({ ...activity, sport: 'trail-run' }).summary.sport).toBe('trail-run');
    expect(listedActivity({ ...activity, sport: 'disc_golf' }).summary.sport).toBe('disc-golf');
    expect(listedActivity({ ...activity, name: ' ' }).summary.name).toBe('Morning gravel ride');
  });

  it("take the track from the file, and the name and sport from the host's list", async () => {
    const { summary } = listedActivity(activity);
    const file = { name: '7.gpx', data: buffer(new TextEncoder().encode(gpx)) };
    const track = await trackFromFile(summary, file);
    expect(track).toMatchObject({ id: '7', name: 'Lake loop', sport: 'gravel-ride' });
    expect(track!.startTime).toBe(activity.startTime);
    // Compressed, under a name that does not say so.
    const packed = { name: '7.gpx', data: buffer(gzipSync(gpx)) };
    expect((await trackFromFile(summary, packed))!.points).toEqual(track!.points);
    expect(await trackFromFile(summary, { name: '7.fit', data: file.data })).toBeNull();
  });
});

describe('opened with one activity', () => {
  it('chooses its day, with the others of that day unticked', () => {
    const at = (id: string, hours: number) => ({
      ...listedActivity(activity).summary,
      id,
      startTime: activity.startTime + hours * 3_600_000,
    });
    const choice = onlyActivity(at('b', 0), [at('a', -2), at('b', 0), at('c', 3), at('d', 24)]);
    expect(choice.excluded).toEqual(['a', 'c']);
    expect(filterSettings(choice, new Date())).toMatchObject({
      from: '2026-05-02',
      to: '2026-05-02',
    });
  });
});
