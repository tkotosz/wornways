// Making a video in the worker: choosing the activities, setting up the replay, drawing
// every frame on an OffscreenCanvas and encoding it to an H.264 MP4 with the browser's
// encoder (WebCodecs), through Mediabunny. A draft is the same video smaller (as large as the
// preview shows it, up to a limit) and at a lower frame rate, to play on the page before the
// real one is made.
//
// Streamed, the video is written as a fragmented MP4 (a header, then a fragment every couple of
// seconds, in order), each piece handed to the page as it is written, so the page can play the
// video while the rest is made. Once complete, it is repackaged into a regular MP4, without
// encoding it again: fragmented files are not as widely supported, and the regular one is the
// file that is downloaded and shared.

import {
  createTileLoader,
  nearPlacesText,
  parseSettings,
  prepareReplay,
  selectTracks,
  videoFileName,
  type CanvasLike,
  type RenderSettings,
  type SelectionProblem,
  type SettingsInput,
  type TileLoader,
  type Track,
} from '@wornways/engine';
import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  CanvasSource,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  canEncodeVideo,
  type StreamTargetChunk,
} from 'mediabunny';
import type { Progress, VideoReport } from '../messages.ts';
import { loadFont } from './font.ts';
import { previewSize } from './poster.ts';
import { SHARE_TARGET_BYTES } from '../share-limit.ts';
import { cacheStorageTileCache } from './tile-cache.ts';

/** Bits per second for a 1080x1920 video at 30 frames per second; other sizes scale with it. */
const FULL_HD_BITRATE = 8_000_000;

/** A draft's frame rate: enough to see how the routes move, at half the frames of 30 fps. */
export const DRAFT_FPS = 15;
/**
 * A draft's bits per second for a frame of 270 x 480 pixels, more for a larger one: its frames
 * are small, but the map's lines need some detail.
 */
const DRAFT_BITRATE = 1_500_000;

/** What went wrong in choosing the activities, in words for the person. */
export function problemText(problem: SelectionProblem, settings: RenderSettings): string {
  if (problem === 'nothing-matches') return 'No activity matches the settings.';
  if (problem === 'nothing-near') return `None of the activities ${nearPlacesText(settings)}.`;
  if (problem === 'nothing-after-trim')
    return 'No usable route remains. Reduce the trim radius to make this video.';
  return 'The chosen activities have no usable route.';
}

/** A problem the person can fix; its message is shown as it is. */
export class VideoProblem extends Error {}

export class Canceled extends Error {}

/** What a streamed video hands the page as it is made: its type, then each piece in order. */
export type VideoStream =
  | { kind: 'type'; mime: string; fps: number; seconds: number }
  | { kind: 'piece'; data: ArrayBuffer; position: number };

/**
 * Makes the canvases of a video, and tells when one of them loses its content. A browser
 * keeps canvases on the GPU; when the GPU restarts they come back empty, and the encoder
 * never takes the next frame. `lost` then fails, so the video can end with a message
 * instead of waiting forever.
 */
function watchedCanvases() {
  let fail: (problem: VideoProblem) => void = () => {};
  const lost = new Promise<never>((_, reject) => (fail = reject));
  // Only ever waited for in a race with the work in progress.
  lost.catch(() => {});
  const createCanvas = (width: number, height: number) => {
    const canvas = new OffscreenCanvas(width, height);
    canvas.addEventListener('contextlost', () =>
      fail(
        new VideoProblem(
          'The video stopped because this device paused the graphics, as phones do when you ' +
            'switch to another app. Keep Wornways open, and make the video again.',
        ),
      ),
    );
    return canvas as unknown as CanvasLike;
  };
  return { createCanvas, lost };
}

export async function makeVideo(
  library: Track[],
  input: SettingsInput,
  signal: AbortSignal,
  onProgress: (progress: Progress) => void,
  loadTiles: TileLoader = createTileLoader({ cache: cacheStorageTileCache }),
  /** A draft: the longer side of its frame in pixels at most. */
  draft?: { longSide: number },
  /** Streams the video to the page as it is made (see the top of this file). */
  onStream?: (stream: VideoStream) => void,
): Promise<{ video: ArrayBuffer; report: VideoReport }> {
  onProgress({ stage: 'choosing' });
  const asked = parseSettings(input);
  // A draft keeps everything but the frame rate and the size, drawn as large as asked.
  const settings = draft ? { ...asked, fps: DRAFT_FPS } : asked;
  const selection = selectTracks(library, settings);
  if (selection.problem) throw new VideoProblem(problemText(selection.problem, settings));
  const tracks = selection.tracks;

  const { width, height } = draft ? previewSize(settings, draft.longSide) : settings;
  const { fps } = settings;
  const fullBitrate = draft
    ? Math.round(DRAFT_BITRATE * ((width * height) / (270 * 480)))
    : Math.round(FULL_HD_BITRATE * ((width * height) / (1080 * 1920)) * (fps / 30));
  if (
    !(await canEncodeVideo('avc', {
      width,
      height,
      quality: new Quality({ bitrate: fullBitrate }),
      frameRate: fps,
    }))
  )
    throw new VideoProblem(`This browser cannot make an H.264 video of ${width}x${height}.`);

  onProgress({ stage: 'map' });
  await loadFont();
  const canvases = watchedCanvases();
  const replay = await prepareReplay(tracks, settings, {
    createCanvas: canvases.createCanvas,
    loadTiles,
    signal,
    size: draft ? { width, height } : undefined,
  });
  if (signal.aborted) throw new Canceled();

  const { renderer } = replay;
  const seconds = renderer.frameCount / fps;
  const quality = new Quality({
    bitrate: draft ? fullBitrate : shareableBitrate(fullBitrate, seconds),
  });
  // Streamed: the pieces are kept, to put the whole file together at the end, and handed on.
  const pieces: { data: Uint8Array; position: number }[] = [];
  const output = onStream
    ? new Output({
        format: new Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 1 }),
        target: new StreamTarget(
          new WritableStream<StreamTargetChunk>({
            write(chunk) {
              const data = chunk.data.slice();
              pieces.push({ data, position: chunk.position });
              const copy = data.slice().buffer;
              onStream({ kind: 'piece', data: copy, position: chunk.position });
            },
          }),
        ),
      })
    : new Output({
        format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
        target: new BufferTarget(),
      });
  const source = new CanvasSource(renderer.canvas as unknown as OffscreenCanvas, {
    codec: 'avc',
    quality,
  });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  try {
    const frames = renderer.frameCount;
    for (let f = 0; f < frames; f++) {
      if (signal.aborted) throw new Canceled();
      renderer.renderFrame(f);
      await Promise.race([source.add(f / fps, 1 / fps), canvases.lost]);
      // Its type, with the codec's details, is known once the first frame is encoded.
      if (f === 0 && onStream)
        onStream({
          kind: 'type',
          mime: await output.getMimeType(),
          fps,
          seconds,
        });
      if (f % 15 === 0) onProgress({ stage: 'drawing', done: f + 1, total: frames });
    }
    onProgress({ stage: 'finishing' });
    await Promise.race([output.finalize(), canvases.lost]);
  } catch (error) {
    await output.cancel();
    throw error;
  }

  const video = onStream ? await regularMp4(pieces) : (output.target as BufferTarget).buffer!;
  return {
    video,
    report: {
      fileName: videoFileName(tracks, settings),
      activities: tracks.length,
      seconds,
      width,
      height,
      fps,
      mapError: replay.map?.error ?? null,
    },
  };
}

/**
 * The bitrate for a video of these seconds: the full one, or less for a long video, so that
 * its file stays small enough to share (share-limit.ts).
 */
export function shareableBitrate(fullBitrate: number, seconds: number): number {
  return Math.min(fullBitrate, Math.floor((SHARE_TARGET_BYTES * 8) / seconds));
}

/** A fragmented MP4, from the pieces written, repackaged as a regular one (not encoded again). */
async function regularMp4(pieces: { data: Uint8Array; position: number }[]): Promise<ArrayBuffer> {
  const size = pieces.reduce(
    (end, piece) => Math.max(end, piece.position + piece.data.byteLength),
    0,
  );
  const file = new Uint8Array(size);
  for (const piece of pieces) file.set(piece.data, piece.position);
  const input = new Input({ source: new BufferSource(file), formats: ALL_FORMATS });
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const conversion = await Conversion.init({ input, output });
  await conversion.execute();
  return output.target.buffer!;
}
