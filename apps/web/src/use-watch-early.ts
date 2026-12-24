// Watching a video while it is made, for the render popup and the editor's draft: the stream
// it plays (stream-player.ts), how far the video is made, and when playback can start or go
// on (watch-early.ts).
//
// It can start (`ready`, Watch now) as soon as a few seconds are made. When playback catches up
// with what is made, it pauses, and goes on by itself with a few seconds ahead again.

import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import type { VideoStreamMessage } from './engine-client.ts';
import type { Progress } from './messages.ts';
import { streamPlayer, type StreamPlayer } from './stream-player.ts';
import { canPlay } from './watch-early.ts';

export function useWatchEarly(video: Ref<HTMLVideoElement | null>) {
  /** The video being streamed; null where the browser cannot play one, or when done with. */
  const stream = shallowRef<StreamPlayer | null>(null);
  /** Whether the streamed video is what shows (it plays, or played on to its end). */
  const watching = ref(false);
  /** Whether frames are being drawn now: the only time it can start or go on by itself. */
  const drawing = ref(false);
  const made = ref(0);
  const total = ref(0);
  /** Where playback caught up with what is made and waits, in seconds; null: it does not. */
  const caughtUp = ref<number | null>(null);
  /** Whether it can start: enough is made, and it can be streamed. */
  const ready = ref(false);
  let fps = 0;

  /** Whether the stream can still be played: there is one, and nothing about it failed. */
  const streamable = computed(() => !!stream.value && !stream.value.broken.value);
  /** How much of the video is made, from 0 to 1. */
  const madeShare = computed(() => (total.value > 0 ? made.value / total.value : 0));
  /** Whether enough is made to play from the start, or from where it waits. */
  const enough = computed(
    () =>
      drawing.value &&
      canPlay({ made: made.value, total: total.value, played: caughtUp.value ?? 0 }),
  );

  /** A new video: a stream for it where the browser can play one, and nothing known yet. */
  function begin(): ((message: VideoStreamMessage) => void) | undefined {
    stop();
    const player = streamPlayer();
    stream.value = player;
    made.value = 0;
    total.value = 0;
    ready.value = false;
    fps = 0;
    if (!player) return undefined;
    return (message) => {
      if (message.type === 'video-type') fps = message.fps;
      player.take(message);
    };
  }

  /** Notes how far the video is made. */
  function progress(p: Progress): void {
    drawing.value = p.stage === 'drawing';
    if (!drawing.value || !p.total || !fps) return;
    made.value = (p.done ?? 0) / fps;
    total.value = p.total / fps;
  }

  function play(): void {
    video.value?.play().catch(() => {
      // Refused without a tap: its controls still start it.
    });
  }

  /** Plays the streamed video. */
  function startWatching(): void {
    if (!streamable.value || watching.value) return;
    watching.value = true;
    play();
  }

  /**
   * Playback caught up with what is made: it pauses there. With enough made already, the next
   * piece is on its way: the browser goes on by itself.
   */
  function onWaiting(): void {
    const element = video.value;
    if (!element || !drawing.value) return;
    const played = element.currentTime;
    if (canPlay({ made: made.value, total: total.value, played })) return;
    element.pause();
    caughtUp.value = played;
  }

  watch(enough, (is) => {
    if (!is) return;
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
