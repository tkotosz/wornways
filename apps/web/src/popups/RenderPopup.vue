<script setup lang="ts">
// Making the video, from Render in the top bar: a stage in the video's shape. While the video
// is made, its progress over the finished picture, with Cancel; then the video itself, with
// Share (where the browser can share files, mostly on phones) and Download. Closing it goes
// back to editing, and stops a video still being made. A video downloaded or shared is
// taken away: `finished` tells the app. The finished video belongs to the
// app frame, which keeps it while the settings stay the same, so Render shows it again
// without making it twice. While the video is made the screen is kept on, and a line asks to
// keep the app open: a phone pauses a hidden page's graphics, which stops the video.
//
// Where the browser can, the video plays while it is made (stream-player.ts): it starts once
// the rest will be made before playback gets there (watch-early.ts), or at once with Watch
// now, and keeps playing when it is done. Anything about that failing falls back to the
// progress, as without it.
import { parseSettings, type SettingsInput } from '@wornways/engine';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import AppPopup from '../components/AppPopup.vue';
import { Canceled, type EngineClient } from '../engine-client.ts';
import type { MadeVideo } from '../made-video.ts';
import type { PlanReport, Progress } from '../messages.ts';
import { streamPlayer, type StreamPlayer } from '../stream-player.ts';
import { secondsUntilPlayable, waitText } from '../watch-early.ts';

const props = defineProps<{
  engine: EngineClient;
  settings: SettingsInput;
  plan: PlanReport | null;
  planError: string;
}>();
const emit = defineEmits<{ close: []; finished: [] }>();
const result = defineModel<MadeVideo | null>('video', { required: true });

const parsed = computed(() => {
  try {
    return parseSettings(props.settings);
  } catch {
    return null;
  }
});
const settingsKey = computed(() => JSON.stringify(props.settings));

/**
 * The stage has the video's shape and is as large as fits: as wide as the page, or as wide
 * as the room under the bars allows at that shape. The room leaves a line under the stage
 * for the music tip, so the stage keeps its size when the video is there.
 */
const stageStyle = computed(() => {
  const [w, h] = parsed.value ? [parsed.value.width, parsed.value.height] : [9, 16];
  const room = '(100dvh - 14rem)';
  return { aspectRatio: `${w} / ${h}`, width: `min(100%, calc(${room} * ${w / h}))` };
});

let left = false;

const progress = ref<Progress | null>(null);
const error = ref('');
let cancel: (() => void) | null = null;

/** The video streamed while it is made, where the browser can play one; null otherwise. */
const stream = shallowRef<StreamPlayer | null>(null);
/** Whether the streamed video is what the stage shows (it plays, or played to its end). */
const watching = ref(false);
const streamVideo = ref<HTMLVideoElement | null>(null);
/** Seconds of video made, and in all. */
const made = ref(0);
const total = ref(0);
/**
 * Seconds of video made a second: the slower of the pace since the first frame and the pace
 * over the last few seconds, as the pace changes along a video (a followed route costs more).
 */
const pace = ref(0);
let paceSamples: { at: number; made: number }[] = [];
const RECENT_PACE_S = 10;
/** Where playback caught up with what is made and waits for more, in seconds; null: it does not. */
const caughtUp = ref<number | null>(null);

/** Whether the stream can still be played: there is one, and nothing about it failed. */
const streamable = computed(() => !!stream.value && !stream.value.broken.value);

function stopStream(): void {
  stream.value?.close();
  stream.value = null;
  watching.value = false;
  caughtUp.value = null;
}

/** Notes how far the video is made, and how fast, for when it can start playing. */
function notePace(p: Progress, fps: number): void {
  if (p.stage !== 'drawing' || !p.total) return;
  made.value = (p.done ?? 0) / fps;
  total.value = p.total / fps;
  const now = performance.now();
  paceSamples.push({ at: now, made: made.value });
  const first = paceSamples[0];
  const elapsed = (now - first.at) / 1000;
  // A few seconds in, the pace says something.
  if (elapsed < 2) return;
  const overall = (made.value - first.made) / elapsed;
  const since = paceSamples.find((sample) => now - sample.at <= RECENT_PACE_S * 1000) ?? first;
  const recentElapsed = (now - since.at) / 1000;
  const recent = recentElapsed >= 2 ? (made.value - since.made) / recentElapsed : overall;
  pace.value = Math.min(overall, recent);
}

/**
 * Seconds until the video can play through as it is made, from the start or from where it
 * caught up; Infinity while not known.
 */
const untilPlayable = computed(() =>
  progress.value?.stage === 'drawing'
    ? secondsUntilPlayable({
        made: made.value,
        total: total.value,
        pace: pace.value,
        played: caughtUp.value ?? 0,
      })
    : Infinity,
);

/** Plays the streamed video: when it can play through, or at once when asked. */
function startWatching(): void {
  if (!streamable.value || watching.value) return;
  watching.value = true;
  streamVideo.value?.play().catch(() => {
    // Playing refused (not allowed without a tap): its controls still start it.
  });
}
watch(untilPlayable, (seconds) => {
  if (seconds !== 0) return;
  if (caughtUp.value === null) startWatching();
  else {
    // Enough is made again to play through from where it waited.
    caughtUp.value = null;
    streamVideo.value?.play().catch(() => {});
  }
});

/**
 * Playback caught up with what is made (the pace dropped): it pauses there, and goes on once
 * the rest can play through, rather than stopping every few seconds.
 */
function onWaiting(): void {
  const video = streamVideo.value;
  if (!video || !progress.value || result.value) return;
  video.pause();
  caughtUp.value = video.currentTime;
}
// Playing failed: back to the progress, as without streaming.
watch(streamable, (ok) => {
  if (!ok) watching.value = false;
});

// Settings that change while it shows (as they may from elsewhere) stop the video made.
watch(settingsKey, () => {
  cancel?.();
  cancel = null;
  progress.value = null;
  result.value = null;
  error.value = '';
  stopStream();
});

const STAGES: Record<Progress['stage'], string> = {
  reading: 'Reading',
  storing: 'Saving',
  choosing: 'Choosing the activities',
  map: 'Loading the map',
  drawing: 'Drawing the video',
  finishing: 'Finishing the video',
};

const percent = computed(() => {
  const p = progress.value;
  if (!p) return 0;
  if (p.stage === 'drawing' && p.total) return Math.round(((p.done ?? 0) / p.total) * 100);
  return p.stage === 'finishing' ? 100 : 0;
});

async function make(): Promise<void> {
  if (progress.value || !props.plan || !parsed.value) return;
  const key = settingsKey.value;
  result.value = null;
  error.value = '';
  progress.value = { stage: 'choosing' };
  stopStream();
  const player = streamPlayer();
  stream.value = player;
  made.value = 0;
  total.value = 0;
  pace.value = 0;
  paceSamples = [];
  const fps = parsed.value.fps;
  const task = props.engine.makeVideo(
    props.settings,
    (p) => {
      if (cancel !== task.cancel || key !== settingsKey.value) return;
      progress.value = p;
      notePace(p, fps);
    },
    player ? { onStream: (message) => player.take(message) } : {},
  );
  cancel = task.cancel;
  try {
    const { video, report } = await task.result;
    if (left || cancel !== task.cancel || key !== settingsKey.value) return;
    const file = new File([video], report.fileName, { type: 'video/mp4' });
    result.value = { file, url: URL.createObjectURL(file), report, settingsKey: key };
    // Played already: it plays on to its end. Otherwise the finished file shows, as always.
    if (watching.value && streamable.value) {
      player?.end();
      if (caughtUp.value !== null) {
        caughtUp.value = null;
        streamVideo.value?.play().catch(() => {});
      }
    } else stopStream();
  } catch (caught) {
    stopStream();
    if (
      !left &&
      cancel === task.cancel &&
      key === settingsKey.value &&
      !(caught instanceof Canceled)
    )
      error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    if (cancel === task.cancel) {
      progress.value = null;
      cancel = null;
    }
  }
}

// Render makes the video at once; the plan it needs may still be on its way.
watch(
  () => !!props.plan && !!parsed.value,
  (ready) => {
    if (ready && !result.value && !progress.value && !error.value) void make();
  },
  { immediate: true },
);

/** Stops making the video, and closes. */
function stop(): void {
  cancel?.();
  emit('close');
}

/** Whether this browser can hand the video to other apps (the system's share sheet). */
const canShare = computed(() => {
  const file = result.value?.file;
  return !!file && 'canShare' in navigator && navigator.canShare({ files: [file] });
});

async function share(): Promise<void> {
  error.value = '';
  try {
    await navigator.share({ files: [result.value!.file] });
    emit('finished');
  } catch (caught) {
    // Closing the share sheet is not a problem.
    if (caught instanceof DOMException && caught.name === 'AbortError') return;
    const reason = caught instanceof Error ? caught.message : String(caught);
    error.value = `The video could not be shared: ${reason}`;
  }
}

/**
 * The screen kept on while the video is made, where the browser allows it: a phone that
 * sleeps pauses the page's graphics. The browser lets go when the page is hidden; coming back
 * while the video is still made takes it again.
 */
let wakeLock: WakeLockSentinel | null = null;
async function keepScreenOn(): Promise<void> {
  if (wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!progress.value) {
      void lock.release();
      return;
    }
    wakeLock = lock;
    lock.addEventListener('release', () => {
      if (wakeLock === lock) wakeLock = null;
    });
  } catch {
    // Not allowed (power saving, or no permission): the line under the progress still asks.
  }
}
function letScreenSleep(): void {
  void wakeLock?.release();
  wakeLock = null;
}
watch(
  () => !!progress.value,
  (making) => (making ? void keepScreenOn() : letScreenSleep()),
  { immediate: true },
);
function onVisibility(): void {
  if (document.visibilityState === 'visible' && progress.value) void keepScreenOn();
}
document.addEventListener('visibilitychange', onVisibility);

// Closing stops a video that is still being made.
onBeforeUnmount(() => {
  left = true;
  cancel?.();
  stopStream();
  document.removeEventListener('visibilitychange', onVisibility);
  letScreenSleep();
});
</script>

<template>
  <AppPopup title="Your video" :closable="true" @close="emit('close')">
    <p v-if="planError" class="error" role="alert">{{ planError }}</p>

    <div class="stage" :style="stageStyle">
      <!-- The video as it is made: in place from the start (its stream opens once it has a
           source), shown once it plays, and the video itself once it is complete. -->
      <video
        v-if="stream && streamable"
        v-show="watching"
        ref="streamVideo"
        :src="stream.url"
        controls
        muted
        playsinline
        disableremoteplayback
        :data-testid="result ? 'result' : 'stream'"
        @error="stream.broken.value = true"
        @waiting="onWaiting"
      />
      <video
        v-if="result && !watching"
        :src="result.url"
        controls
        autoplay
        muted
        playsinline
        data-testid="result"
      />
      <div v-else-if="!result && !watching" class="cover">
        <div v-if="progress" class="progress" data-testid="progress">
          <span
            >{{ STAGES[progress.stage] }}<template v-if="percent">, {{ percent }}%</template></span
          >
          <div class="bar"><div :style="{ width: `${percent}%` }" /></div>
          <span class="keep-open" data-testid="keep-open"
            >Keep Wornways open until your video is ready.</span
          >
          <template v-if="streamable && untilPlayable > 0 && untilPlayable < Infinity">
            <span class="starts" data-testid="starts-in"
              >Starts playing in {{ waitText(untilPlayable) }}</span
            >
            <button type="button" class="secondary watch" @click="startWatching">Watch now</button>
          </template>
        </div>
        <button v-else-if="error" type="button" class="secondary" @click="make">Try again</button>
      </div>
    </div>
    <!-- Watching while the rest is made: how far it is. -->
    <p v-if="watching && progress" class="making muted" data-testid="still-making">
      <template v-if="caughtUp !== null && untilPlayable < Infinity"
        >Waiting for more of the video, {{ waitText(untilPlayable) }}.</template
      >
      <template v-else
        >Still making the video<template v-if="percent">, {{ percent }}%</template>.</template
      >
      Keep Wornways open.
    </p>

    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <!-- The video has no sound: the apps people post to let them pick a song there. -->
    <p v-if="result" class="music muted" data-testid="music-note">
      Tip: add music when you post it to Instagram or TikTok.
    </p>
    <p v-if="result?.report.mapError" class="error">
      The map could not be loaded, so the video has no map: {{ result.report.mapError }}.
      <button type="button" class="link" @click="make">Try again</button>
    </p>

    <template #footer>
      <button v-if="progress" type="button" class="secondary" @click="stop">Cancel</button>
      <template v-else-if="result">
        <!-- Where sharing works, it is the main thing to do and comes last; elsewhere Download
             is the main thing. -->
        <a
          :class="canShare ? 'secondary' : 'primary'"
          class="download"
          :href="result.url"
          :download="result.file.name"
          @click="emit('finished')"
        >
          Download
        </a>
        <button v-if="canShare" type="button" class="primary" @click="share">Share</button>
      </template>
    </template>
  </AppPopup>
</template>

<style scoped>
/* The video's shape, as large as fits under the bars (its width is set in the script). */
.stage {
  position: relative;
  min-width: 12rem;
  margin: 0 auto;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #050608;
}

.stage video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

/* Under the bar: smaller, as it is advice, not progress. */
.keep-open {
  color: var(--muted);
  font-size: 0.82rem;
}

/* Over the dark stage: the progress in the middle. */
.cover {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(5, 6, 9, 0.45);
}

.progress {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.8rem;
  width: min(80%, 18rem);
  padding: 1rem;
  border-radius: 12px;
  background: rgba(5, 6, 9, 0.75);
  text-align: center;
}

.bar {
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: var(--line);
  overflow: hidden;
}

/*
 * The bar moves in small steps, without a transition, on purpose. An animation here keeps
 * the page drawing 60 times a second for as long as the video is made, and the browser
 * then holds back the GPU work of the worker that draws the video: with a 0.2 s transition
 * a video took about half as long again.
 */
.bar div {
  height: 100%;
  background: linear-gradient(90deg, var(--accent), var(--accent-strong));
}

.download {
  text-decoration: none;
}

.starts {
  color: var(--muted);
  font-size: 0.85rem;
}

.watch {
  padding: 0.45rem 1rem;
}

.making {
  margin: 0.75rem 0 0;
  font-size: 0.9rem;
  text-align: center;
}

.music {
  margin: 0.75rem 0 0;
  font-size: 0.9rem;
  text-align: center;
}
</style>
