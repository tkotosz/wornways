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
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import AppPopup from '../components/AppPopup.vue';
import { Canceled, type EngineClient } from '../engine-client.ts';
import type { MadeVideo } from '../made-video.ts';
import type { PlanReport, Progress } from '../messages.ts';
import { SHARE_LIMIT_BYTES } from '../share-limit.ts';
import MakingOverlay from '../components/MakingOverlay.vue';
import { useWatchEarly } from '../use-watch-early.ts';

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

const streamVideo = ref<HTMLVideoElement | null>(null);
const early = useWatchEarly(streamVideo);
const { stream, watching, streamable, madeShare, shownWait, caughtUp, ready } = early;

// Settings that change while it shows (as they may from elsewhere) stop the video made.
watch(settingsKey, () => {
  cancel?.();
  cancel = null;
  progress.value = null;
  result.value = null;
  error.value = '';
  early.stop();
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
  const onStream = early.begin();
  const task = props.engine.makeVideo(
    props.settings,
    (p) => {
      if (cancel !== task.cancel || key !== settingsKey.value) return;
      progress.value = p;
      early.progress(p);
    },
    onStream ? { onStream } : {},
  );
  cancel = task.cancel;
  try {
    const { video, report } = await task.result;
    if (left || cancel !== task.cancel || key !== settingsKey.value) return;
    const file = new File([video], report.fileName, { type: 'video/mp4' });
    result.value = { file, url: URL.createObjectURL(file), report, settingsKey: key };
    // Played already: it plays on to its end. Otherwise the finished file shows, as always.
    early.finish();
  } catch (caught) {
    early.stop();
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

/** Whether this browser can hand video files to other apps (the system's share sheet). */
const browserShares = computed(() => {
  const file = result.value?.file;
  return !!file && 'canShare' in navigator && navigator.canShare({ files: [file] });
});
/** A video made small enough to share can still come out too large (share-limit.ts). */
const tooLargeToShare = computed(
  () => browserShares.value && result.value!.file.size > SHARE_LIMIT_BYTES,
);
const canShare = computed(() => browserShares.value && !tooLargeToShare.value);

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
  early.stop();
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
        @waiting="early.onWaiting"
      />
      <MakingOverlay
        v-if="watching && progress"
        :share="madeShare"
        :waiting="caughtUp !== null ? shownWait : null"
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
          <template v-if="ready && !watching">
            <button type="button" class="primary watch" @click="early.startWatching">
              Watch now
            </button>
            <span class="starts" data-testid="watch-note"
              >Watch while the rest of your video is made.</span
            >
          </template>
        </div>
        <button v-else-if="error" type="button" class="secondary" @click="make">Try again</button>
      </div>
    </div>

    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="tooLargeToShare" class="muted" data-testid="too-large-to-share">
      This video is too large to share from here. Download it, then share it from your gallery.
    </p>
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

.music {
  margin: 0.75rem 0 0;
  font-size: 0.9rem;
  text-align: center;
}
</style>
