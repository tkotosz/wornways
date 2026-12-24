// What the embedded app and the page around it (the host) say to each other. The app runs in
// a frame of the host, both from the same origin. It opens two channels and sends the host
// their other ends: one for the page and one for the worker, so an activity's file goes to
// the worker without a stop at the page. On both, the app asks and the host answers.
//
// Host pages use this through serve.ts, which is published with the embedded build, so both
// sides usually are of one version. PROTOCOL tells when they are not: a host page still open
// from before an update.

/** Raised when a message changes in a way the other side has to know of. */
export const PROTOCOL = 1;

/** One of the host's activities. */
export type HostActivity = {
  id: string;
  name: string;
  /** In Wornways' own naming ("ride", "trail-run"), or as Garmin names it ("road_biking"). */
  sport: string;
  /** Epoch milliseconds. */
  startTime: number;
  distanceM: number;
  /** Where it starts and ends, for the filters by place. */
  start?: { lat: number; lon: number };
  end?: { lat: number; lon: number };
  /** Changes whenever its file does, so that a kept track is fetched again. */
  version: string;
};

/** An activity's original file: FIT, GPX or TCX, also gzip-compressed. */
export type HostFile = { name: string; data: ArrayBuffer };

/** What the app is told when it opens. */
export type HostWelcome = {
  /** What to call the host, as in "Close and go back to <name>". */
  name: string;
  /** An activity to open the editor with. */
  activity: string | null;
  /** Whether the host can make videos itself (see `HostRendering`). */
  renders: boolean;
};

/** How the host makes videos in the background, for the choice Render offers then. */
export type HostRendering = {
  /** A line about it: where the video is made and how the person learns it is done. */
  note: string;
  /** Why it cannot be used right now; null when it can. */
  problem: string | null;
};

/** A video for the host to make. */
export type HostRender = {
  activities: string[];
  /**
   * The render settings (see docs/render-settings.md) that differ from the defaults, by name.
   * The ones that choose activities are left out, except the period, which can give the title.
   */
  settings: Record<string, string | boolean>;
  /** The time zone the days and times of the video are in. */
  timeZone: string;
};

/** Every question the app asks, with its answer. */
export type HostCalls = {
  welcome: { ask: null; answer: HostWelcome };
  list: { ask: null; answer: HostActivity[] };
  file: { ask: string; answer: HostFile };
  rendering: { ask: null; answer: HostRendering };
  /** Answers with a line that tells the person what happens now. */
  render: { ask: HostRender; answer: string };
  close: { ask: null; answer: null };
};

export type HostCall = keyof HostCalls;
export type Question = {
  [K in HostCall]: { id: number; call: K; ask: HostCalls[K]['ask'] };
}[HostCall];
export type Answer = { id: number; answer: unknown } | { id: number; problem: string };

/** The app's first message, to the page around it, with the two channels' ends. */
export type Connect = { type: 'wornways-connect'; protocol: number };
