<script setup lang="ts">
// Choosing the activities the video shows, with filters and by ticking them. The list and the
// other filters come once a period is picked. Nothing is deleted here. The button at the
// bottom takes the activities ticked to the editor. A card at the top offers the year video
// in one tap (year-video.ts).
import { computed } from 'vue';
import { placeMissing, type Choice } from '../choice.ts';
import ActivityFilters from '../components/ActivityFilters.vue';
import ActivityGrid from '../components/ActivityGrid.vue';
import AppPopup from '../components/AppPopup.vue';
import DemoGuide from '../components/DemoGuide.vue';
import LoadingStatus from '../components/LoadingStatus.vue';
import SourceCard from '../components/SourceCard.vue';
import type { EngineClient } from '../engine-client.ts';
import { countText } from '../format.ts';
import type { ActivitySummary, MatchReport, Source } from '../messages.ts';

const props = defineProps<{
  engine: EngineClient;
  closable: boolean;
  library: ActivitySummary[];
  /** Which activities the filters match. */
  matched: MatchReport;
  distanceScale: { min: number; max: number } | null;
  strava?: boolean;
  /** Where the activities come from, told above the filters. */
  source: Source;
  busy?: string;
  /** The filters changed and the list shown is still the one from before. */
  matching?: boolean;
  notice?: string;
  canRetry?: boolean;
  /** What the source keeps on this device, to manage from here: "Manage files". */
  manage: string | null;
  /** The year whose video the card offers; null: no card. */
  yearOffer: number | null;
  /** The year video was asked for and waits for the year's activities. */
  yearPending?: boolean;
}>();
const choice = defineModel<Choice>({ required: true });
const emit = defineEmits<{
  close: [];
  menu: [];
  switch: [];
  store: [];
  next: [];
  retry: [];
  year: [];
}>();

/** Under the source's name, on its card at the top: what it holds. */
const SOURCE_NOTES: Record<Source, string> = {
  files: 'On this device',
  strava: 'Your activities',
  rwgps: 'Your trips',
  demo: 'Made-up activities',
};

const byId = computed(() => new Map(props.library.map((a) => [a.id, a])));
const rows = computed(() => props.matched.ids.flatMap((id) => byId.value.get(id) ?? []));
const ticked = computed(() => rows.value.filter((a) => !choice.value.excluded.includes(a.id)));
const usable = computed(
  () =>
    choice.value.period !== null &&
    !props.busy &&
    !props.matching &&
    ticked.value.length > 0 &&
    !placeMissing(choice.value),
);
</script>

<template>
  <AppPopup
    title="Choose your activities"
    :closable="closable"
    @close="emit('close')"
    @menu="emit('menu')"
  >
    <SourceCard
      data-testid="source"
      :source="source"
      :note="SOURCE_NOTES[source]"
      @switch="emit('switch')"
    >
      <template v-if="manage">
        ·
        <button type="button" class="link" @click="emit('store')">{{ manage }}</button>
      </template>
    </SourceCard>
    <div v-if="yearOffer !== null" class="year-card" data-testid="year-card">
      <div class="year-text">
        <b>Your {{ yearOffer }} in one video</b>
        <span>Every activity of the year, one after another, then your totals.</span>
      </div>
      <button
        type="button"
        class="primary make"
        :disabled="yearPending || !!busy"
        @click="emit('year')"
      >
        Make it
      </button>
    </div>
    <DemoGuide v-if="source === 'demo'" />
    <ActivityFilters
      v-model="choice"
      :engine="engine"
      :library="library"
      :strava="strava"
      :distance-scale="distanceScale"
    />

    <LoadingStatus v-if="busy" :text="busy" />
    <p v-if="notice" class="muted" role="status">{{ notice }}</p>

    <p v-if="placeMissing(choice)" class="error">
      Set the place, or turn off its filter, to go on.
    </p>
    <p v-else-if="matched.problem" class="error" role="alert">
      {{ matched.problem }}
      <button v-if="canRetry && !busy" type="button" class="link" @click="emit('retry')">
        Try again
      </button>
    </p>

    <ActivityGrid
      v-if="rows.length && choice.period !== null"
      :excluded="choice.excluded"
      :rows="rows"
      :strava="strava"
      :rwgps="source === 'rwgps'"
      mode="select"
      test-id="chosen"
      @update:excluded="choice = { ...choice, excluded: $event }"
    />

    <template #footer>
      <button type="button" class="primary" :disabled="!usable" @click="emit('next')">
        {{
          usable && choice.period !== null
            ? `Use ${countText(ticked.length, 'activity', 'activities')}`
            : 'Use these activities'
        }}
      </button>
    </template>
  </AppPopup>
</template>

<style scoped>
/* The year video: like the source card above it, with the accent's edge and its one button. */
.year-card {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  margin-bottom: 1.1rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--accent);
  border-radius: 14px;
  background: var(--panel);
}

.year-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.year-text b {
  font-size: 1.05rem;
}

.year-text span {
  color: var(--muted);
  font-size: 0.82rem;
}

.make {
  flex: none;
  padding: 0.55rem 1.1rem;
  white-space: nowrap;
}
</style>
