// The activities of the page around the embedded app, its only source. The host gives the
// whole list and, one at a time, the activities' original files, read here like files a
// person adds; the tracks are kept in this browser (track-cache.ts), so a file is asked for
// once.

import type { SettingsInput, Track, TrackEnd } from '@wornways/engine';
import { askOver, type AskHost } from '../embedded/ask.ts';
import type { ActivitySummary, MatchReport, Progress } from '../messages.ts';
import { identity, listedActivity, trackFromFile } from './host-activity.ts';
import { RemoteActivities, type RemoteActivity } from './remote-activities.ts';
import { createTrackCache } from './track-cache.ts';

/** Files asked for at the same time. */
const FILE_REQUESTS = 6;

const tracks = createTrackCache('wornways-host-tracks', 'wornways-host-cache');

export class HostSession {
  private readonly lifetime = new AbortController();
  private readonly ask: AskHost;
  private readonly activities: RemoteActivities;

  /** Map tiles are kept in this browser, as for files. */
  readonly loadTiles = undefined;

  constructor(port: MessagePort) {
    this.ask = askOver(port);
    this.activities = new RemoteActivities('', this.signal, (row, signal) =>
      this.loadTrack(row, signal),
    );
  }

  get signal(): AbortSignal {
    return this.lifetime.signal;
  }

  /** The host's activities, newest first. */
  async list(signal: AbortSignal): Promise<ActivitySummary[]> {
    const active = AbortSignal.any([this.activities.startList(), signal]);
    const rows = (await this.ask('list', null)).map(listedActivity);
    active.throwIfAborted();
    // Tracks of activities the host no longer has go.
    await tracks.keepOnly(new Set(rows.map((row) => row.summary.id)));
    active.throwIfAborted();
    return this.activities.setList(rows);
  }

  match(input: SettingsInput): MatchReport {
    return this.activities.match(input);
  }

  places(input: SettingsInput, end: TrackEnd) {
    return this.activities.places(input, end);
  }

  prioritize(ids: string[]): void {
    this.activities.prioritize(ids);
  }

  /** Reads the tracks still missing; returns the ids of activities without a usable one. */
  prepare(ids: string[], signal: AbortSignal, onProgress: (p: Progress) => void) {
    return this.activities.prepare(ids, signal, FILE_REQUESTS, (done, total) =>
      onProgress({ stage: 'reading', done, total }),
    );
  }

  selected(ids: string[]): Promise<Track[]> {
    return this.activities.selected(ids);
  }

  private async loadTrack(row: RemoteActivity, signal: AbortSignal): Promise<Track | null> {
    const kept = await tracks.read(row.summary.id, row.version);
    signal.throwIfAborted();
    // The name and sport are always the list's: they may have changed since.
    if (kept) return { ...identity(row.summary), ...kept };
    const file = await this.ask('file', row.summary.id);
    signal.throwIfAborted();
    const track = await trackFromFile(row.summary, file);
    if (track) await tracks.write(track, row.version, row.summary);
    return track;
  }
}
