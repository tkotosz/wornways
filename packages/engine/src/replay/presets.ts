// Presets: named recipes for how a video plays. A preset gives values to a few settings;
// settings given explicitly win over them, and the others keep their defaults. Some
// presets are meant for several activities, one for a single activity.

/** A preset's name, as the `preset` setting takes it. */
export type Preset = 'recap' | 'all-at-once' | 'multiday-trip' | 'highlight';

export type PresetDefinition = {
  help: string;
  /** Whether the preset is meant for one activity or for several. */
  activities: 'one' | 'several';
  /** Setting values: text as entered, or on/off for a switch. */
  settings: Record<string, string | boolean>;
};

export const PRESETS: Record<Preset, PresetDefinition> = {
  recap: {
    help:
      'activities in date order: home framed and drawn in batches, each activity that leaves ' +
      'it followed in turn, ending on the whole map, then the totals',
    activities: 'several',
    settings: {
      camera: 'home',
      'end-pause': '1',
      'totals-card': true,
      'totals-pause': '1',
      layout: 'hero',
    },
  },
  'all-at-once': {
    help: 'every activity starts at the same moment and moves at its real pace',
    activities: 'several',
    settings: { group: 'all', 'group-pace': 'real', duration: '30', layout: 'hero-pair' },
  },
  'multiday-trip': {
    help:
      'one day after another, a longer day getting more time, the camera following the route, ' +
      'then the totals',
    activities: 'several',
    settings: {
      group: 'day',
      share: 'distance',
      'group-pace': 'fit',
      duration: '45',
      camera: 'follow',
      'totals-card': true,
      layout: 'hero',
    },
  },
  highlight: {
    help: 'for one activity: a 15-second clip, the camera following the route',
    activities: 'one',
    settings: { duration: '15', camera: 'follow', layout: 'classic-pair' },
  },
};

/** Every preset, in the order they are offered: the first one is the default. */
export const PRESET_NAMES = Object.keys(PRESETS) as Preset[];
