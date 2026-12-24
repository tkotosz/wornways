// The page around the embedded app as the source of activities: its list, the choice over
// it, fetching the chosen activities' tracks, and where it can make videos. It is there from
// the start and never changes, so there is nothing to connect, switch or manage.

import { ref, watch } from 'vue';
import { NO_CHOICE, onlyActivity, type Choice } from '../choice.ts';
import { Canceled, type DownloadProgress, type EngineClient } from '../engine-client.ts';
import type { ActivitySummary } from '../messages.ts';
import { useMatches } from '../use-matches.ts';
import type { Host } from './connect.ts';
import type { HostRendering } from './protocol.ts';

/** The choice over the activities, for the tab's next visit. */
const CHOICE = 'wornways-host-choice';

const initialChoice = (): Choice => ({ ...NO_CHOICE, period: 'this-month' });

function restoredChoice(): Choice {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CHOICE) ?? 'null') as Choice | null;
    return saved ? { ...initialChoice(), ...saved } : initialChoice();
  } catch {
    return initialChoice();
  }
}

const message = (caught: unknown) => (caught instanceof Error ? caught.message : String(caught));

export function useHost(engine: EngineClient, host: Host | null) {
  const busy = ref('');
  const error = ref('');
  const notice = ref('');
  const rows = ref<ActivitySummary[]>([]);
  const choice = ref<Choice>(restoredChoice());
  const { matches, matching } = useMatches(engine, 'host', choice, rows);
  let port = host?.forWorker ?? null;

  /** Reads the list; false when it could not be read. */
  async function open(): Promise<boolean> {
    error.value = '';
    notice.value = '';
    busy.value = 'Loading your activities…';
    try {
      const started = engine.startHost(port);
      port = null;
      rows.value = await started;
      if (!rows.value.length) notice.value = 'There are no activities with a route yet.';
      return true;
    } catch (caught) {
      error.value = message(caught);
      return false;
    } finally {
      busy.value = '';
    }
  }

  /** Chooses only the activity the host opened the app with; false when it is not listed. */
  function chooseOnly(id: string): boolean {
    const activity = rows.value.find((row) => row.id === id);
    if (!activity) {
      notice.value = 'That activity has no route, so there is nothing to show of it.';
      return false;
    }
    choice.value = onlyActivity(activity, rows.value);
    return true;
  }

  /** Tracks being read before going on; null when none are. */
  const download = ref<DownloadProgress | null>(null);

  /** Fetches the chosen activities' tracks before going on; false when that did not work out. */
  async function prepare(ids: string[]): Promise<boolean> {
    error.value = '';
    notice.value = '';
    busy.value = 'Loading the activities chosen…';
    const task = engine.prepareHost(ids, ({ done = 0, total = ids.length }) => {
      if (download.value) download.value = { ...download.value, done, total };
    });
    download.value = { done: 0, total: ids.length, cancel: task.cancel };
    try {
      const missing = await task.result;
      if (missing.length) {
        const unavailable = new Set(missing);
        rows.value = rows.value.filter((row) => !unavailable.has(row.id));
        notice.value =
          'Some of the activities chosen had no usable route and were taken off the list.';
      }
      return missing.length === 0;
    } catch (caught) {
      if (caught instanceof Canceled)
        notice.value = 'Loading canceled. What was loaded so far is kept.';
      else error.value = message(caught);
      return false;
    } finally {
      download.value = null;
      busy.value = '';
    }
  }

  /** How the host makes videos, asked for each time: it may have changed. Null: it does not. */
  async function rendering(): Promise<HostRendering | null> {
    if (!host?.renders) return null;
    try {
      return await host.ask('rendering', null);
    } catch (caught) {
      return { note: '', problem: message(caught) };
    }
  }

  // Activities ticked again are fetched first.
  watch(
    () => choice.value.excluded,
    (after, before) => {
      const unticked = new Set(after);
      const ticked = before.filter((id) => !unticked.has(id));
      if (ticked.length && rows.value.length) engine.prioritizeHost(ticked);
    },
  );
  watch(
    choice,
    () => {
      try {
        sessionStorage.setItem(CHOICE, JSON.stringify(choice.value));
      } catch {
        // Remembering is optional when browser storage is blocked or full.
      }
    },
    { deep: true },
  );

  return {
    busy,
    error,
    notice,
    rows,
    choice,
    matches,
    matching,
    open,
    chooseOnly,
    prepare,
    download,
    rendering,
  };
}
