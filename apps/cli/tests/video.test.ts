import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import type { ReplayParts } from '@wornways/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { writeVideo } from '../src/video.ts';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

describe('writeVideo', () => {
  let folder = '';
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it.skipIf(!hasFfmpeg)(
    'stops and reports a frame that cannot be drawn',
    async () => {
      folder = await mkdtemp(path.join(os.tmpdir(), 'wornways-video-'));
      const replay = {
        width: 64,
        height: 64,
        fps: 30,
        renderer: {
          canvas: createCanvas(64, 64),
          frameCount: 10,
          renderFrame(frame: number) {
            // Long enough for ffmpeg to be up and waiting for frames, where it ignores a
            // plain kill.
            const until = Date.now() + 500;
            while (Date.now() < until);
            if (frame === 1) throw new Error('frame 1 failed');
          },
        },
      } as unknown as ReplayParts;
      await expect(writeVideo(replay, path.join(folder, 'video.mp4'))).rejects.toThrow(
        'frame 1 failed',
      );
      expect(await readdir(folder)).toEqual([]);
    },
    10_000,
  );
});
