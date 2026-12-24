// Reads the activities the page around the embedded app gives: a line of its list, and an
// original file.

import { defaultActivityName, garminSport, importFiles, type Track } from '@wornways/engine';
import type { HostActivity, HostFile } from '../embedded/protocol.ts';
import type { ActivitySummary } from '../messages.ts';
import type { RemoteActivity } from './remote-activities.ts';

/** What the host's list says of an activity, whatever its file says. */
export const identity = ({ id, name, sport }: ActivitySummary) => ({ id, name, sport });

/** One of the host's activities, as the list holds it. */
export function listedActivity(activity: HostActivity): RemoteActivity {
  const { id, startTime, distanceM, start, end, version } = activity;
  // Garmin's own names have underscores; what the table lacks still reads as a sport.
  const sport = garminSport(activity.sport) ?? activity.sport.replaceAll('_', '-');
  const name = activity.name.trim() || defaultActivityName(sport, startTime);
  return { summary: { id, name, sport, startTime, distanceM }, start, end, version };
}

/** The track in an activity's original file; null when the file has no usable one. */
export async function trackFromFile(
  summary: ActivitySummary,
  { name, data }: HostFile,
): Promise<Track | null> {
  const bytes = new Uint8Array(data);
  // Files are read by their names: a compressed one whose name does not say so gets ".gz".
  const compressed = bytes[0] === 0x1f && bytes[1] === 0x8b && !/\.gz$/i.test(name);
  const { activities } = await importFiles([
    {
      name: compressed ? `${name}.gz` : name,
      size: bytes.length,
      read: async (offset, length) => bytes.subarray(offset, offset + length),
    },
  ]);
  const track = activities[0];
  return track ? { ...track, ...identity(summary) } : null;
}
