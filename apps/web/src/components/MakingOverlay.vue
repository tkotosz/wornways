<script setup lang="ts">
// Over a video playing while it is made: how much is made, as a bar along the top of the
// picture (the player's own controls are at the bottom) and a badge in its corner, and while
// playback waits for more, a note in the middle saying for about how long.
import { waitText } from '../watch-early.ts';

defineProps<{
  /** How much of the video is made, from 0 to 1. */
  share: number;
  /** Seconds playback waits for more; null while it does not. */
  waiting: number | null;
}>();
</script>

<template>
  <div class="making-overlay" data-testid="making">
    <div class="made" aria-hidden="true"><div :style="{ width: `${share * 100}%` }" /></div>
    <span class="badge" role="status">Making · {{ Math.round(share * 100) }}%</span>
    <span v-if="waiting !== null" class="waiting" data-testid="waiting">
      Waiting for the rest<template v-if="waiting < Infinity"> · {{ waitText(waiting) }}</template>
    </span>
  </div>
</template>

<style scoped>
/* Over the video, letting taps through to its controls. */
.making-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.made {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  height: 4px;
  background: rgba(255, 255, 255, 0.18);
}

.made div {
  height: 100%;
  background: linear-gradient(90deg, var(--accent), var(--accent-strong));
}

.badge {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  background: rgba(5, 6, 9, 0.75);
  color: #fff;
  font-size: 0.85rem;
  font-weight: 600;
}

.waiting {
  position: absolute;
  top: 50%;
  left: 50%;
  padding: 0.55rem 1rem;
  border-radius: 12px;
  background: rgba(5, 6, 9, 0.8);
  color: #fff;
  font-size: 0.95rem;
  white-space: nowrap;
  transform: translate(-50%, -50%);
}
</style>
