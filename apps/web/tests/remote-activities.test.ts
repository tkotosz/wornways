import { describe, expect, it } from 'vitest';
import { STRIDE, type Track } from '@wornways/engine';
import { RemoteActivities, type RemoteActivity } from '../src/worker/remote-activities.ts';

const row = (id: string, startTime: number): RemoteActivity => ({
  summary: { id, name: id, sport: 'ride', startTime, distanceM: 1000 },
  version: '1',
});

describe('activities of a connected source', () => {
  it('stop matching once found to have no usable track, until the list is read again', async () => {
    const source = new RemoteActivities('Test', new AbortController().signal, async (activity) =>
      activity.summary.id === 'empty'
        ? null
        : ({ ...activity.summary, points: new Float64Array(2 * STRIDE) } satisfies Track),
    );
    const rows = [row('good', 2), row('empty', 1)];
    source.startList();
    source.setList(rows);
    expect(source.match({}).ids).toEqual(['good', 'empty']);

    const missing = await source.prepare(['good', 'empty'], new AbortController().signal, 2);
    expect(missing).toEqual(['empty']);
    expect(source.match({}).ids).toEqual(['good']);
    expect(source.rows()).toHaveLength(2);

    source.startList();
    source.setList(rows);
    expect(source.match({}).ids).toEqual(['good', 'empty']);
  });
});
