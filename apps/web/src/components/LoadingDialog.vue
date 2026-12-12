<script setup lang="ts">
// The activity list of a connected service loading, as a dialog over the page: the list and
// the sports filter fill in only once it is here, and a note on the page could be off the
// screen. Like the download dialog, it opens only when loading takes a moment. Loading a
// list cannot be canceled, so Escape does nothing.
import { onBeforeUnmount, onMounted, ref, useId } from 'vue';

defineProps<{ text: string }>();

/** How long loading may take before the dialog opens, in milliseconds. */
const DELAY_MS = 500;

const titleId = useId();
const dialog = ref<HTMLDialogElement | null>(null);

let timer: ReturnType<typeof setTimeout> | undefined;
onMounted(() => (timer = setTimeout(() => dialog.value?.showModal(), DELAY_MS)));
onBeforeUnmount(() => {
  clearTimeout(timer);
  dialog.value?.close();
});
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="loading-dialog"
      :aria-labelledby="titleId"
      data-testid="loading-dialog"
      @cancel.prevent
    >
      <h2 :id="titleId" role="status">{{ text }}</h2>
      <div class="bar" aria-hidden="true"><div /></div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.loading-dialog {
  width: min(24rem, calc(100% - 2rem));
  padding: 1.25rem;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  color: var(--text);
}

.loading-dialog[open] {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.loading-dialog::backdrop {
  background: rgb(0 0 0 / 68%);
}

h2 {
  margin: 0;
  font-size: 1.1rem;
}

.bar {
  position: relative;
  height: 6px;
  border-radius: 3px;
  background: var(--line);
  overflow: hidden;
}

.bar div {
  position: absolute;
  inset: 0 auto 0 0;
  width: 35%;
  border-radius: 3px;
  background: linear-gradient(90deg, var(--accent), var(--accent-strong));
  animation: slide 1.2s ease-in-out infinite;
}

@keyframes slide {
  from {
    left: -35%;
  }
  to {
    left: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .bar div {
    animation: none;
    width: 100%;
    opacity: 0.5;
  }
}
</style>
