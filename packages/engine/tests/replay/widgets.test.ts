import { describe, expect, it } from 'vitest';
import { METRICS } from '../../src/replay/render.ts';
import { TOTALS_FIELDS } from '../../src/replay/totals-card.ts';
import { iconOf } from '../../src/replay/icons.ts';
import {
  defaultLabel,
  hasUnit,
  labelTextOf,
  parseWidgets,
  valueLines,
  widgetsText,
  type Widget,
} from '../../src/replay/widgets.ts';

describe('widgets as text', () => {
  const widgets: Widget[] = [
    { kind: 'text', text: 'Mallorca, "the island"', x: 50, y: 8, size: 100 },
    { kind: 'text', text: null, x: 50, y: 50, size: 140 },
    { kind: 'metric', metric: 'distance', label: 'off', x: 20.5, y: 88, size: 120 },
    { kind: 'metric', metric: 'count', label: 'under', x: 50, y: 70, size: 100 },
    { kind: 'chart', chart: 'elevation', x: 50, y: 93, size: 100 },
    { kind: 'chart', chart: 'heart-rate', x: 50, y: 85, size: 100 },
  ];

  it('is written and read back as the same widgets, a label mode only when not the usual', () => {
    const text = widgetsText(widgets);
    expect(text).toBe(
      'text:"Mallorca, \\"the island\\""@50,8;text@50,50,140;distance:off@20.5,88,120;count@50,70;elevation-chart@50,93;heart-rate-chart@50,85',
    );
    expect(parseWidgets(text, METRICS)).toEqual(widgets);
  });

  it('takes percent signs and spaces, and nothing for no widgets', () => {
    expect(parseWidgets(' time@10%, 20% ; ', METRICS)).toEqual([
      { kind: 'metric', metric: 'time', label: 'under', x: 10, y: 20, size: 100 },
    ]);
    expect(parseWidgets('', METRICS)).toEqual([]);
  });

  it.each([
    ['speed@1,2', '"speed" is not a widget'],
    ['time@1', 'expected x,y or x,y,size in percent after "time@" at character 7'],
    ['time@120,2', 'a place is from 0 to 100 percent, got 120,2'],
    ['time@1,2,300', 'a size is from 50 to 250 percent, got 300'],
    [
      'distance:short@1,2',
      '"distance" takes the label mode off, before, after, above, under, its words in double quotes, nounit, icon, not "short"',
    ],
    ['distance:"a":"b"@1,2', 'not ""'],
    ['distance:"open@1,2', 'the text has no closing double quote'],
    [
      'moving:hm:hms@1,2',
      'its words in double quotes, nounit, icon, the format hms, hm, h, d, not "hms"',
    ],
    [
      'elevation-chart:off@1,2',
      '"elevation-chart" takes the color orange, red, yellow, green, blue, purple, pink, white or icon, not "off"',
    ],
    ['climb-chart@1,2', '"climb-chart" is not a widget'],
    ['text:"open@1,2', 'the text has no closing double quote'],
  ])('rejects %j', (text, message) => {
    expect(() => parseWidgets(text, METRICS)).toThrow(message);
  });
});

describe('formats', () => {
  it('takes a time, date or clock format after the label mode, or alone, and writes it back', () => {
    const text = 'moving:after:hm@20,80;date:dm@50,8;start:12h@50,20;time@10,10';
    const widgets = parseWidgets(text, METRICS);
    expect(widgets.map((w) => (w.kind === 'metric' ? [w.label, w.format] : null))).toEqual([
      ['after', 'hm'],
      ['off', 'dm'],
      ['under', '12h'],
      ['under', undefined],
    ]);
    expect(widgetsText(widgets)).toBe(text);
    // The usual format is not written.
    expect(widgetsText(parseWidgets('moving:hms@1,2', METRICS))).toBe('moving@1,2');
    // On the totals card a time is in hours unless told otherwise, and has no label mode.
    const card = parseWidgets('moving:hm@1,2;time:h@1,2', TOTALS_FIELDS);
    expect(widgetsText(card, { card: true })).toBe('moving:hm@1,2;time@1,2');
  });

  it('writes a value in the format picked, with its words in that format', () => {
    const longest = {
      value: '5:15:00',
      number: '5:15:00',
      label: 'max time per ride',
      name: 'Max time per activity',
      formats: {
        hm: { value: '5:15', number: '5:15', label: 'max time per ride' },
        d: { value: '0.2 days', number: '0.2', label: 'max time per ride' },
      },
    };
    expect(valueLines(longest, 'under', 'hm')).toEqual({
      above: '',
      line: '5:15',
      under: 'max time per ride',
    });
    expect(valueLines(longest, 'after', 'd')).toEqual({
      above: '',
      line: '0.2 days max time per ride',
      under: '',
    });
    expect(valueLines(longest, 'off')).toEqual({ above: '', line: '5:15:00', under: '' });
  });
});

describe('labels', () => {
  const climbed = { value: '1,200 m', number: '1,200', label: 'climbed', name: 'Climb' };

  it('start with the words under the value, except the date, which has none', () => {
    expect(defaultLabel('climb')).toBe('under');
    expect(defaultLabel('avg-heart-rate')).toBe('under');
    expect(defaultLabel('date')).toBe('off');
    expect(defaultLabel('activity')).toBe('off');
  });

  it('put the words before, after, above or under the value, or leave them out', () => {
    const lines = (mode: Parameters<typeof valueLines>[1]) => valueLines(climbed, mode);
    expect(lines('off')).toEqual({ above: '', line: '1,200 m', under: '' });
    expect(lines('before')).toEqual({ above: '', line: 'climbed 1,200 m', under: '' });
    expect(lines('after')).toEqual({ above: '', line: '1,200 m climbed', under: '' });
    expect(lines('above')).toEqual({ above: 'climbed', line: '1,200 m', under: '' });
    expect(lines('under')).toEqual({ above: '', line: '1,200 m', under: 'climbed' });
  });

  it('take words of their own in place of the usual ones, and none for an empty text', () => {
    expect(valueLines(climbed, 'before', undefined, '↑')).toEqual({
      above: '',
      line: '↑ 1,200 m',
      under: '',
    });
    expect(valueLines(climbed, 'under', undefined, '')).toEqual({
      above: '',
      line: '1,200 m',
      under: '',
    });
    expect(labelTextOf(climbed)).toBe('climbed');
    expect(labelTextOf(climbed, 'up')).toBe('up');
  });

  it('leave out the unit when asked, for a value that has one', () => {
    expect(valueLines(climbed, 'under', undefined, undefined, false)).toEqual({
      above: '',
      line: '1,200',
      under: 'climbed',
    });
    expect(hasUnit(climbed)).toBe(true);
    expect(hasUnit({ value: '25', number: '25', label: 'rides', name: 'Total activities' })).toBe(
      false,
    );
    const widgets = parseWidgets('climb:nounit:"m up"@1,2;distance:after:nounit@1,2', METRICS);
    expect(widgets.map((w) => (w.kind === 'metric' ? w.unit : null))).toEqual([false, false]);
    expect(widgetsText(widgets)).toBe('climb:"m up":nounit@1,2;distance:after:nounit@1,2');
  });

  it('take an icon in front of the value when asked, one for each kind of value', () => {
    const widgets = parseWidgets('distance:icon@1,2;avg-power:after:icon@1,2;climb@1,2', METRICS);
    expect(widgets.map((w) => (w.kind === 'metric' ? w.icon : null))).toEqual([
      true,
      true,
      undefined,
    ]);
    expect(widgetsText(widgets)).toBe('distance:icon@1,2;avg-power:after:icon@1,2;climb@1,2');
    expect(iconOf('max-distance')).toBe('road');
    expect(iconOf('avg-power')).toBe('bolt');
    expect(iconOf('time-of-day')).toBe('clock');
    expect(iconOf('activity')).toBe('flag');
    expect(iconOf('min-time')).toBe('stopwatch');
    expect(iconOf('moving-days')).toBe('calendar');
  });

  it('give a chart a color of its own, written only when not its usual one, and an icon', () => {
    const widgets = parseWidgets(
      'power-chart:blue@50,80;speed-chart:blue@50,90;heart-rate-chart:icon:green@50,70',
      METRICS,
    );
    expect(widgets).toMatchObject([
      { kind: 'chart', chart: 'power', color: 'blue' },
      { kind: 'chart', chart: 'speed', color: 'blue' },
      { kind: 'chart', chart: 'heart-rate', color: 'green', icon: true },
    ]);
    expect(widgetsText(widgets)).toBe(
      'power-chart:blue@50,80;speed-chart@50,90;heart-rate-chart:green:icon@50,70',
    );
  });

  it("take a chart's width and height apart, and no other widget's", () => {
    const widgets = parseWidgets('elevation-chart@50,90,120x60;power-chart@50,80,80x80', METRICS);
    expect(widgets).toMatchObject([
      { kind: 'chart', chart: 'elevation', size: 120, height: 60 },
      { kind: 'chart', chart: 'power', size: 80 },
    ]);
    expect(widgets[1]).not.toHaveProperty('height');
    expect(widgetsText(widgets)).toBe('elevation-chart@50,90,120x60;power-chart@50,80,80');
    expect(() => parseWidgets('distance@50,90,120x60', METRICS)).toThrow(
      'expected x,y or x,y,size in percent after "distance@"',
    );
    expect(() => parseWidgets('speed-chart@50,90,120x300', METRICS)).toThrow(
      'a size is from 50 to 250 percent, got 300',
    );
  });

  it('write words of their own in double quotes, back as they were read', () => {
    const text = 'distance:above:"so \\"far\\""@20,80;climb:"↑":before@50,80;count:""@1,2';
    const widgets = parseWidgets(text, METRICS);
    expect(widgets.map((w) => (w.kind === 'metric' ? [w.label, w.labelText] : null))).toEqual([
      ['above', 'so "far"'],
      ['before', '↑'],
      ['under', ''],
    ]);
    expect(widgetsText(widgets)).toBe(
      'distance:above:"so \\"far\\""@20,80;climb:before:"↑"@50,80;count:""@1,2',
    );
    // On the totals card too, where a value starts as over the replay.
    const text2 = 'distance:"km together"@1,2;moving:after@1,2;date@1,2';
    const card = parseWidgets(text2, TOTALS_FIELDS);
    expect(card.map((w) => (w.kind === 'metric' ? w.label : null))).toEqual([
      'under',
      'after',
      'off',
    ]);
    expect(widgetsText(card, { card: true })).toBe(text2);
  });
});

describe("the activity's name", () => {
  it('is a value over the replay, never on the totals card', () => {
    expect(parseWidgets('activity@50,20', METRICS)).toEqual([
      { kind: 'metric', metric: 'activity', label: 'off', x: 50, y: 20, size: 100 },
    ]);
    expect(TOTALS_FIELDS).not.toContain('activity');
  });

  it('sits left, in the middle (the usual, not written) or right in its widget', () => {
    const widgets = parseWidgets(
      'activity:left@20,85;activity:center@50,10;activity:right@80,85',
      METRICS,
    );
    expect(widgets.map((w) => (w.kind === 'metric' ? w.align : null))).toEqual([
      'left',
      undefined,
      'right',
    ]);
    expect(widgetsText(widgets)).toBe('activity:left@20,85;activity@50,10;activity:right@80,85');
    // The date too, at the left unless set; on the totals card, neither.
    const dates = parseWidgets('date@1,2;date:center@1,2;date:left@1,2', METRICS);
    expect(dates.map((w) => (w.kind === 'metric' ? w.align : null))).toEqual([
      undefined,
      'center',
      undefined,
    ]);
    expect(widgetsText(dates)).toBe('date@1,2;date:center@1,2;date@1,2');
    expect(() => parseWidgets('date:center@1,2', TOTALS_FIELDS, { chart: false })).toThrow(
      'not "center"',
    );
    expect(() => parseWidgets('distance:left@1,2', METRICS)).toThrow('not "left"');
  });
});
