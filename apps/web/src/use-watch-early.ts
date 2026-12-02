// Watching a video while it is made, for the render popup and the editor's draft: the stream
// it plays (stream-player.ts), how far the video is made and how fast, and when playback can
// start or go on (watch-early.ts).
//
// It can start (`ready`, Watch now) once the rest will be made before playback gets there,
// counting on less than the pace measured (START_TRUST), and on less again each time it caught
// up anyway. Caught up, it pauses and goes on by itself by the same rule from where it is,
// rather than stopping every few seconds. The pace is the slower of the pace since the first
// frame and over the last 10 s.

import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import type { VideoStreamMessage } from './engine-client.ts';
import type { Progress } from './messages.ts';
import { streamPlayer, type StreamPlayer } from './stream-player.ts';
import { START_TRUST, TRUST_AFTER_WAIT, secondsUntilPlayable } from './watch-early.ts';

/** Seconds over which the recent pace is measured. */
const RECENT_PACE_S = 10;

export function useWatchEarly(video: Ref<HTMLVideoElement | null>) {
  /** The video being streamed; null where the browser cannot play one, or when done with. */
  const stream = shallowRef<StreamPlayer | null>(null);
  /** Whether the streamed video is what shows (it plays, or played on to its end). */
  const watching = ref(false);
  /** Whether frames are being drawn now: the only time it can start or go on by itself. */
  const drawing = ref(false);
  const made = ref(0);
  const total = ref(0);
  const pace = ref(0);
  const trust = ref(START_TRUST);
  /** Where playback caught up with what is made and waits, in seconds; null: it does not. */
  const caughtUp = ref<number | null>(null);
  /**
   * Whether it can start: the rest will be made before playback gets there. Once so, it stays
   * so, so Watch now does not come and go as the pace swings.
   */
  const ready = ref(false);
  let fps = 0;
  let samples: { at: number; made: number }[] = [];

  /** Whether the stream can still be played: there is one, and nothing about it failed. */
  const streamable = computed(() => !!stream.value && !stream.value.broken.value);
  /** How much of the video is made, from 0 to 1. */
  const madeShare = computed(() => (total.value > 0 ? made.value / total.value : 0));
  /** Seconds until it can play through, from the start or from where it waits; Infinity: unknown. */
  const untilPlayable = computed(() =>
    drawing.value
      ? secondsUntilPlayable({
          made: made.value,
          total: total.value,
          pace: pace.value * trust.value,
          played: caughtUp.value ?? 0,
        })
      : Infinity,
  );

  /** A new video: a stream for it where the browser can play one, and nothing known yet. */
  function begin(): ((message: VideoStreamMessage) => void) | undefined {
    stop();
    const player = streamPlayer();
    stream.value = player;
    made.value = 0;
    total.value = 0;
    pace.value = 0;
    trust.value = START_TRUST;
    ready.value = false;
    fps = 0;
    samples = [];
    if (!player) return undefined;
    return (message) => {
      if (message.type === 'video-type') fps = message.fps;
      player.take(message);
    };
  }

  /** Notes how far the video is made, and how fast. */
  function progress(p: Progress): void {
    drawing.value = p.stage === 'drawing';
    if (!drawing.value || !p.total || !fps) return;
    made.value = (p.done ?? 0) / fps;
    total.value = p.total / fps;
    const now = performance.now();
    samples.push({ at: now, made: made.value });
    const first = samples[0];
    const elapsed = (now - first.at) / 1000;
    // A few seconds in, the pace says something.
    if (elapsed < 2) return;
    const overall = (made.value - first.made) / elapsed;
    const since = samples.find((sample) => now - sample.at <= RECENT_PACE_S * 1000) ?? first;
    const recentElapsed = (now - since.at) / 1000;
    const recent = recentElapsed >= 2 ? (made.value - since.made) / recentElapsed : overall;
    pace.value = Math.min(overall, recent);
  }

  function play(): void {
    video.value?.play().catch(() => {
      // Refused without a tap: its controls still start it.
    });
  }

  /** Plays the streamed video: when it can play through, or at once when asked. */
  function startWatching(): void {
    if (!streamable.value || watching.value) return;
    watching.value = true;
    play();
  }

  /** Playback caught up with what is made: it pauses there, counting on a slower pace. */
  function onWaiting(): void {
    const element = video.value;
    if (!element || !drawing.value || caughtUp.value !== null) return;
    element.pause();
    caughtUp.value = element.currentTime;
    trust.value *= TRUST_AFTER_WAIT;
  }

  /**
   * The wait as shown: the estimate eased (a third of the way at each update), so it counts
   * down steadily while the pace swings; the rule itself still uses the plain estimate.
   */
  const shownWait = ref(Infinity);
  watch(untilPlayable, (seconds) => {
    shownWait.value =
      !Number.isFinite(seconds) || !Number.isFinite(shownWait.value) || seconds === 0
        ? seconds
        : shownWait.value + (seconds - shownWait.value) / 3;
  });

  watch(untilPlayable, (seconds) => {
    if (seconds !== 0) return;
    if (!watching.value) ready.value = streamable.value;
    else if (caughtUp.value !== null) {
      caughtUp.value = null;
      play();
    }
  });
  // Playing failed: back to the progress, as without streaming.
  watch(streamable, (ok) => {
    if (!ok) watching.value = false;
  });

  /**
   * The video is complete: one being watched plays on to its end (true); otherwise the stream
   * is let go of, and the finished file shows (false).
   */
  function finish(): boolean {
    drawing.value = false;
    if (watching.value && streamable.value) {
      stream.value?.end();
      if (caughtUp.value !== null) {
        caughtUp.value = null;
        play();
      }
      return true;
    }
    stop();
    return false;
  }

  /** Lets go of the stream (stopped, failed, or replaced). */
  function stop(): void {
    stream.value?.close();
    stream.value = null;
    watching.value = false;
    drawing.value = false;
    caughtUp.value = null;
    ready.value = false;
  }

  return {
    stream,
    watching,
    streamable,
    madeShare,
    untilPlayable,
    shownWait,
    caughtUp,
    ready,
    begin,
    progress,
    startWatching,
    onWaiting,
    finish,
    stop,
  };
}
