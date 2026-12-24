// The way from a source to the editor: which popup comes next. The app is one screen, the
// editor, and everything else happens in popups over it. A source first needs connecting
// (Strava, Ride with GPS) or files (the files source while it has none); then the activities
// are chosen, and the editor opens on Playback, where the mode is picked.

import type { Source } from './messages.ts';

/** The popups that lead to the editor, and the one that makes the video. */
export type Popup =
  | 'source'
  | 'connect'
  | 'store'
  | 'activities'
  | 'preset'
  /** Where to make the video, when the page around the embedded app can make it too. */
  | 'render-where'
  | 'render';

/** Where a source stands when it is picked. */
export interface SourceState {
  /** Strava or Ride with GPS: connected in this browser. */
  connected: boolean;
  /** How many activities the files source holds. */
  files: number;
}

/** What a picked source needs before its activities can be chosen. */
export function afterSource(
  source: Source,
  state: SourceState,
): 'connect' | 'store' | 'activities' {
  if ((source === 'strava' || source === 'rwgps') && !state.connected) return 'connect';
  if (source === 'files' && state.files === 0) return 'store';
  return 'activities';
}
