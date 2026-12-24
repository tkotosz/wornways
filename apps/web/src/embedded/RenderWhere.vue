<script setup lang="ts">
// Where to make the video, asked by Render when the page around the app can make videos too:
// now on this device, the usual and faster way, or in the background there. A small panel over
// the editor. Sent to the background, the app may be closed.
import { onMounted, ref, useId } from 'vue';
import type { HostRendering } from './protocol.ts';

const props = defineProps<{
  /** How the host makes videos; null while it is asked. */
  rendering: HostRendering | null;
  /** Hands the video to the host. Rejects with a message for the person. */
  send: () => Promise<void>;
}>();
const emit = defineEmits<{ close: []; here: [] }>();

const titleId = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const sending = ref(false);
const error = ref('');

onMounted(() => dialog.value?.showModal());

function tapped(event: MouseEvent): void {
  if (event.target === dialog.value) emit('close');
}

async function background(): Promise<void> {
  if (sending.value) return;
  sending.value = true;
  error.value = '';
  try {
    await props.send();
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : String(caught);
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    class="where"
    :aria-labelledby="titleId"
    @cancel.prevent="emit('close')"
    @click="tapped"
  >
    <div class="panel">
      <header>
        <h2 :id="titleId">Make your video</h2>
        <button type="button" class="close" aria-label="Close" @click="emit('close')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </header>
      <button type="button" class="way now" autofocus @click="emit('here')">
        <b>Render now</b>
        <span>On this device. Keep Wornways open until it is ready.</span>
      </button>
      <button
        type="button"
        class="way"
        :disabled="!rendering || !!rendering.problem || sending"
        @click="background"
      >
        <b>{{ sending ? 'Sending…' : 'Render in the background' }}</b>
        <span v-if="rendering">{{ rendering.problem ?? rendering.note }}</span>
      </button>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </div>
  </dialog>
</template>

<style scoped>
.where {
  width: min(26rem, calc(100% - 2rem));
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 16px;
  color: var(--text);
  background: var(--panel);
}

.where::backdrop {
  background: rgb(0 0 0 / 60%);
}

.panel {
  display: grid;
  gap: 0.7rem;
  padding: 1rem;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

h2 {
  margin: 0;
  font-size: 1.1rem;
}

.close {
  display: flex;
  margin: -0.4rem;
  padding: 0.4rem;
  border: 0;
  border-radius: 10px;
  color: var(--muted);
  background: none;
}

.close svg {
  width: 1.5rem;
  height: 1.5rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.way {
  display: grid;
  gap: 0.25rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--line);
  border-radius: 12px;
  color: var(--text);
  background: transparent;
  text-align: left;
}

.way b {
  font-size: 1rem;
}

.way span {
  color: var(--muted);
  font-size: 0.85rem;
  line-height: 1.4;
}

.way:not(:disabled):hover {
  border-color: var(--accent);
}

.way:disabled {
  opacity: 0.55;
  cursor: default;
}

/* The usual way, as the app's main buttons look. */
.now {
  border: 0;
  color: #160a02;
  background: linear-gradient(90deg, var(--accent), var(--accent-strong));
}

.now span {
  color: rgb(22 10 2 / 80%);
}

.error {
  margin: 0;
}
</style>
