// Playing a video while it is made: a MediaSource fed with the pieces the worker streams (a
// fragmented MP4, in order), for the render popup's video. Where the browser has no
// MediaSource for it, or anything about playing it fails, `broken` says so and the popup
// shows the progress instead, as without streaming.

import { ref, type Ref } from 'vue';
import type { VideoStreamMessage } from './engine-client.ts';

export type StreamPlayer = {
  /** For the video's `src`, which must be set for the stream to open. */
  url: string;
  /** Takes the stream's type, then its pieces. */
  take: (message: VideoStreamMessage) => void;
  /** The last piece is in: the stream ends once it is played in. */
  end: () => void;
  /** Lets go of the stream. */
  close: () => void;
  /** Playing it failed, or cannot work here. */
  broken: Ref<boolean>;
};

type MediaSourceClass = typeof MediaSource;

/**
 * This browser's MediaSource: the usual one, or ManagedMediaSource (Safari on iPhone, 17.1
 * and later), which needs remote playback turned off on the video. Null without either.
 */
export function mediaSourceClass(): MediaSourceClass | null {
  const managed = (globalThis as { ManagedMediaSource?: MediaSourceClass }).ManagedMediaSource;
  return globalThis.MediaSource ?? managed ?? null;
}

/** A player for one streamed video; null where this browser cannot play one. */
export function streamPlayer(): StreamPlayer | null {
  const Source = mediaSourceClass();
  if (!Source) return null;
  const media = new Source();
  const url = URL.createObjectURL(media);
  const broken = ref(false);
  const opened = new Promise<void>((resolve) =>
    media.addEventListener('sourceopen', () => resolve(), { once: true }),
  );
  let buffer: SourceBuffer | null = null;
  const queue: ArrayBuffer[] = [];
  let ended = false;

  /** Appends the next piece once the last one is in; ends the stream after the last. */
  const pump = () => {
    if (broken.value || !buffer || buffer.updating) return;
    const next = queue.shift();
    if (next) {
      try {
        buffer.appendBuffer(next);
      } catch {
        broken.value = true;
      }
      return;
    }
    if (ended && media.readyState === 'open') {
      try {
        media.endOfStream();
      } catch {
        // Ending is a courtesy: the whole video is in either way.
      }
    }
  };

  return {
    url,
    broken,
    take: (message) => {
      if (broken.value) return;
      if (message.type === 'video-piece') {
        queue.push(message.data);
        pump();
        return;
      }
      if (!Source.isTypeSupported(message.mime)) {
        broken.value = true;
        return;
      }
      void opened.then(() => {
        if (broken.value) return;
        try {
          buffer = media.addSourceBuffer(message.mime);
        } catch {
          broken.value = true;
          return;
        }
        buffer.addEventListener('updateend', pump);
        buffer.addEventListener('error', () => (broken.value = true));
        // Its whole length from the start: the player's bar has its final length, with the
        // part not made yet shown as still loading, as a streamed video's is.
        try {
          media.duration = message.seconds;
        } catch {
          // Without it the bar grows with what is made.
        }
        pump();
      });
    },
    end: () => {
      ended = true;
      pump();
    },
    close: () => URL.revokeObjectURL(url),
  };
}
