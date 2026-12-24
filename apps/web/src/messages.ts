// Every message between the page and the worker. The page sends requests, each with an id;
// the worker answers each request with exactly one final reply carrying the same id, and
// may send progress for it before that.

import type {
  ChartKind,
  FrequentPlace,
  Grouping,
  Metric,
  MetricValue,
  OverlayBoxes,
  Widget,
  SensorChannel,
  SettingsInput,
  TrackEnd,
} from '@wornways/engine';

export type PickedFile = { path: string; file: File };

/** An open Strava session, as the page and the worker know it (see strava-auth.ts). */
export type StravaGrant = {
  expiresAt: number;
  sessionId: string;
  cacheKey: string;
};

/**
 * Where a request's activities come from: this device's library, Strava, Ride with GPS, the
 * demo, or the page around the embedded app.
 */
export type Source = 'files' | 'strava' | 'rwgps' | 'demo' | 'host';

export type Request =
  | { type: 'read-library'; id: number }
  | { type: 'add-files'; id: number; files: PickedFile[] }
  /** Deletes the activities with these ids, or every activity. */
  | { type: 'delete-activities'; id: number; ids: string[] | 'all' }
  | { type: 'strava-start'; id: number; grant: StravaGrant }
  | {
      type: 'strava-list';
      id: number;
      from: number | null;
      to: number | null;
      activityChanged: boolean;
    }
  /** Whether Strava's activities in this period differ from the list held; nothing changes. */
  | { type: 'strava-check'; id: number; from: number; to: number }
  | { type: 'strava-prepare'; id: number; ids: string[] }
  | { type: 'strava-prioritize'; id: number; ids: string[] }
  | { type: 'strava-end'; id: number; disconnect: boolean }
  /** A Strava connection that is not the source, to count the tracks it keeps here. */
  | { type: 'strava-keep'; id: number; grant: StravaGrant }
  /** Stops using Strava as the source, keeping the sign-in and the cached tracks. */
  | { type: 'strava-close'; id: number }
  /** Opens Ride with GPS as the source and lists the account's trips. */
  | { type: 'rwgps-start'; id: number }
  | { type: 'rwgps-prepare'; id: number; ids: string[] }
  | { type: 'rwgps-prioritize'; id: number; ids: string[] }
  /** Closes it; `forget` also deletes the tracks kept on this device (on disconnect). */
  | { type: 'rwgps-end'; id: number; forget: boolean }
  /** The activities whose tracks a connected service's source keeps on this device. */
  | { type: 'downloaded'; id: number; service: 'strava' | 'rwgps' }
  /** How many tracks a service keeps on this device, also while it is not the source. */
  | { type: 'downloaded-count'; id: number; service: 'strava' | 'rwgps' }
  /** Deletes some of those tracks, or all; they are fetched again when needed. */
  | { type: 'forget-downloaded'; id: number; service: 'strava' | 'rwgps'; ids: string[] | 'all' }
  /** Loads the demo's activities into memory, and lets them go again. */
  | { type: 'demo-start'; id: number }
  | { type: 'demo-end'; id: number }
  /**
   * Lists the activities of the page around the embedded app, asked over `port`, which comes
   * with the first request only.
   */
  | { type: 'host-start'; id: number; port: MessagePort | null }
  | { type: 'host-prepare'; id: number; ids: string[] }
  | { type: 'host-prioritize'; id: number; ids: string[] }
  /** Which activities the "Which activities" settings choose. */
  | { type: 'match'; id: number; settings: SettingsInput; source: Source }
  /** The places most of the activities these settings choose start or end at, to suggest. */
  | { type: 'places'; id: number; settings: SettingsInput; end: TrackEnd; source: Source }
  /**
   * The video; a draft is smaller (its longer side `longSide` pixels at most) and at a low
   * frame rate, for the preview to play.
   */
  | {
      type: 'make-video';
      id: number;
      settings: SettingsInput;
      source: Source;
      draft?: { longSide: number };
      /** Hand the video to the page as it is made: its type, then each piece (`video-piece`). */
      stream?: boolean;
    }
  /** A still of the video: its last frame, or how it ends (the finished totals or end card). */
  | {
      type: 'make-poster';
      id: number;
      settings: SettingsInput;
      source: Source;
      scene: PosterScene;
      /** The picture without its widgets, for an editor that draws them itself. */
      bare: boolean;
      /** The picture's longer side in pixels at most, for the size it is shown at. */
      longSide: number;
    }
  /** How the video the settings describe will be paced, without drawing it. */
  | { type: 'plan'; id: number; settings: SettingsInput; source: Source }
  /** Stops the request with the given id; that request then replies "canceled". */
  | { type: 'cancel'; id: number };

export type Reply =
  | { type: 'library'; id: number; activities: ActivitySummary[] }
  | { type: 'files-added'; id: number; report: ImportReport; activities: ActivitySummary[] }
  | { type: 'matched'; id: number; match: MatchReport }
  | { type: 'places'; id: number; places: FrequentPlace[] }
  | { type: 'progress'; id: number; progress: Progress }
  /** A streamed video's type (with its codec's details), once known. */
  | { type: 'video-type'; id: number; mime: string; fps: number; seconds: number }
  /** A piece of a streamed video, in order: its bytes and where they go in the file. */
  | { type: 'video-piece'; id: number; data: ArrayBuffer; position: number }
  | { type: 'video-made'; id: number; video: ArrayBuffer; report: VideoReport }
  /**
   * The still; for the last frame also where each widget was drawn, the widgets drawn, and
   * each value this video can show.
   */
  | ({ type: 'poster-made'; id: number } & Poster)
  | { type: 'planned'; id: number; plan: PlanReport }
  | { type: 'strava-started' | 'strava-ended' | 'strava-closed' | 'strava-kept'; id: number }
  | { type: 'strava-listed'; id: number; activities: ActivitySummary[] }
  | { type: 'strava-checked'; id: number; changed: boolean }
  | { type: 'strava-prepared'; id: number; unavailable: string[] }
  | { type: 'strava-prioritized'; id: number }
  | { type: 'downloaded'; id: number; activities: ActivitySummary[] }
  | { type: 'downloaded-count'; id: number; count: number }
  | { type: 'demo-started'; id: number; activities: ActivitySummary[] }
  | { type: 'demo-ended'; id: number }
  | { type: 'rwgps-started'; id: number; activities: ActivitySummary[] }
  | { type: 'rwgps-prepared'; id: number; unavailable: string[] }
  | { type: 'rwgps-prioritized' | 'rwgps-ended'; id: number }
  | { type: 'host-started'; id: number; activities: ActivitySummary[] }
  | { type: 'host-prepared'; id: number; unavailable: string[] }
  | { type: 'host-prioritized'; id: number }
  /** `expired`: the Strava session ended; `disconnected`: the Ride with GPS connection did. */
  | { type: 'failed'; id: number; message: string; expired?: boolean; disconnected?: boolean }
  | { type: 'canceled'; id: number };

/** Which activities the filters match. */
export type MatchReport = {
  /** The matching activities, newest first. */
  ids: string[];
  /** Why nothing matches; null when something does. */
  problem: string | null;
};

/** What the page shows of an activity; the points stay in the worker. */
export type ActivitySummary = {
  id: string;
  name: string;
  sport: string;
  /** Epoch milliseconds. */
  startTime: number;
  distanceM: number;
};

/** What happened to the files of one "add files" request. */
export type ImportReport = {
  /** Activities added to the library. */
  added: number;
  /** Activities that were in the library already. */
  alreadyThere: number;
  /** Of those, the ones whose name or sport the export's activity list changed. */
  renamed: number;
  /** Files with an activity but no positions, such as an indoor workout. */
  withoutGps: string[];
  /** Files that could not be read, and why. */
  unreadable: { file: string; reason: string }[];
  /** Files that are not activities, such as the photos of an export. */
  ignored: number;
};

/** Where a long task is. `done` and `total` count files while reading, frames while drawing. */
export type Progress = {
  stage: 'reading' | 'storing' | 'choosing' | 'map' | 'drawing' | 'finishing';
  done?: number;
  total?: number;
};

/** How a video will be paced. */
/** A still of the video, with what the editor needs to arrange the widgets on it. */
export type Poster = {
  image: Blob;
  boxes: OverlayBoxes;
  /** The widgets drawn: the ones set, or the ones the other settings describe. */
  widgets: Widget[];
  /** Each value this video can show, as it stands at the end. */
  values: [Metric, MetricValue][];
  /** The shape of each chart the activities can show, values from 0 to 1. */
  profiles: Partial<Record<ChartKind, number[]>>;
  /** For the ending, when the totals card shows: its widgets and each total it can show. */
  totals: { widgets: Widget[]; values: [Metric, MetricValue][] } | null;
};

export type PlanReport = {
  activities: number;
  meters: number;
  privacyOmitted: number;
  title: string;
  hasElevation: boolean;
  /** The charts the activities can show: the speed, and the ones some recorded. */
  charts: ChartKind[];
  /** The sensor channels some selected activity recorded, such as heart rate. */
  sensors: SensorChannel[];
  /** Whether some selected activity gives its calories. */
  hasCalories: boolean;
  /** The replay's length in seconds, without the end card. */
  seconds: number;
  /**
   * The groups: how many, what each covers, how long, and whether it is one race of every
   * activity; null for a single activity.
   */
  groups: {
    count: number;
    unit: Grouping;
    shortest: number;
    longest: number;
    race: boolean;
  } | null;
  /** For the home camera: the steps at home, what each covers, and how many are followed. */
  home: { homeSteps: number; unit: 'month' | 'week' | 'day' | 'activity'; followed: number } | null;
  /** Whether the length was chosen from the period of the activities, not entered. */
  lengthFromPeriod: boolean;
  /** Whether a group's activities move at their real pace rather than finishing together. */
  realPace: boolean;
  /** Whether the camera follows the activities in each group in turn. */
  follows: boolean;
  /** Whether the follow camera was asked for but the activities are too short to follow. */
  followTooShort: boolean;
  /** How much of a group's time, in percent, the next group starts early. */
  overlap: number;
};

export type VideoReport = {
  fileName: string;
  activities: number;
  seconds: number;
  /** The frame's size and rate as made: a draft's are smaller than the settings'. */
  width: number;
  height: number;
  fps: number;
  /** Why the map could not be drawn; null when it was, or when the settings leave it out. */
  mapError: string | null;
};

/** What a still shows: the replay's last frame, or the video's ending after it. */
export type PosterScene = 'replay' | 'ending';
