// Downloaded tracks kept in the browser's Cache Storage, one cache for each connected source,
// so a period used before is not downloaded again. Each track is stored with its activity's
// version; a track of another version is not used. Storing is optional: when the browser
// refuses, tracks are fetched. Each track also carries what the list says of its activity
// (name, date, sport, distance), so what is kept can be shown without asking the source.

import type { Track } from '@wornways/engine';
import type { ActivitySummary } from '../messages.ts';
import { decodeTrack, encodeTrack, type TrackRecord } from './track-record.ts';

const VERSION = 'X-Wornways-Version';
/** The activity's summary as URI-encoded JSON: header values cannot hold every character. */
const SUMMARY = 'X-Wornways-Summary';
const CALORIES = 'X-Wornways-Calories';

export type KeptTrack = TrackRecord & Pick<Track, 'calories'>;

/** The cache called `name`; its entries are named by a path under this site. */
export function createTrackCache(name: string, path: string) {
  const address = (id: string) => `/${path}/${encodeURIComponent(id)}`;

  async function use<T>(operation: (cache: Cache) => Promise<T>): Promise<T | undefined> {
    try {
      return await operation(await caches.open(name));
    } catch {
      return undefined;
    }
  }

  return {
    /** The stored track of this version of an activity: its start, points and sensor values. */
    read(id: string, version: string): Promise<KeptTrack | undefined> {
      return use(async (cache) => {
        const entry = await cache.match(address(id));
        if (!entry) return;
        if (entry.headers.get(VERSION) !== version) {
          await cache.delete(address(id));
          return;
        }
        const track = decodeTrack(new Float64Array(await entry.arrayBuffer()));
        if (!track) await cache.delete(address(id));
        const calories = entry.headers.get(CALORIES);
        return track && calories !== null ? { ...track, calories: Number(calories) } : track;
      });
    },

    async write(track: Track, version: string, summary: ActivitySummary): Promise<void> {
      await use(async (cache) => {
        const headers: Record<string, string> = {
          [VERSION]: version,
          [SUMMARY]: encodeURIComponent(JSON.stringify(summary)),
        };
        if (track.calories !== undefined) headers[CALORIES] = String(track.calories);
        await cache.put(address(track.id), new Response(encodeTrack(track), { headers }));
      });
    },

    /**
     * What the stored tracks are, newest first. A track stored without its summary is
     * deleted: it is fetched again, with one, when a video needs it.
     */
    async summaries(): Promise<ActivitySummary[]> {
      const list =
        (await use(async (cache) => {
          const found: ActivitySummary[] = [];
          for (const request of await cache.keys()) {
            const summary = (await cache.match(request))?.headers.get(SUMMARY);
            if (summary) found.push(JSON.parse(decodeURIComponent(summary)) as ActivitySummary);
            else await cache.delete(request);
          }
          return found;
        })) ?? [];
      return list.sort((a, b) => b.startTime - a.startTime);
    },

    /** Deletes these activities' stored tracks. */
    async delete(ids: string[]): Promise<void> {
      await use((cache) => Promise.all(ids.map((id) => cache.delete(address(id)))));
    },

    /** Removes the tracks of activities that are no longer in the source's list. */
    async keepOnly(ids: Set<string>): Promise<void> {
      await use(async (cache) => {
        const stored = await cache.keys();
        const gone = stored.filter((request) => {
          const id = decodeURIComponent(new URL(request.url).pathname.split('/').pop() ?? '');
          return !ids.has(id);
        });
        await Promise.all(gone.map((request) => cache.delete(request)));
      });
    },

    async clear(): Promise<void> {
      await caches.delete(name).catch(() => false);
    },
  };
}
