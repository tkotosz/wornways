# Wornways inside another page

The web app has a second build, the embedded one, for a page that has activities of its own: a
training log, say. The page (the host) shows the app in a frame and answers what it asks for.
The app then has no sources to choose, no files to add and nothing to install; everything else
is the app as on the site: filters, presets, widgets, preview, and making the video on the
person's device.

It is on npm as `@tkotosz/wornways-embed`, with the version number of the Wornways release it was
built from (`npm run build:embedded` makes it, in `apps/web/dist-embedded/`). In it:

- `app/`: the built app. Serve this folder from the host's own origin, below any path.
- The module itself: `serveWornways`, the host's side of the conversation.

```ts
import { serveWornways } from '@tkotosz/wornways-embed';

const frame = document.querySelector('iframe')!;
const stop = serveWornways(frame, {
  name: 'Training log',
  list: async () => [
    {
      id: '7',
      name: 'Morning ride',
      sport: 'ride',
      startTime: 1767258000000,
      distanceM: 42000,
      version: '1',
    },
  ],
  file: async (id) => ({ name: `${id}.fit`, data: await loadFile(id) }),
  close: () => history.back(),
});
frame.src = '/wornways/embedded.html';
```

Call it before the frame loads. `stop()` ends it, when the host's page goes away.

- **Activities.** `list` gives only activities that have a route. `sport` is in Wornways' naming or
  Garmin's. `start` and `end` are optional; without them, filtering by place finds nothing.
  `activity` opens the editor with that one.
- **Files.** The original FIT, GPX or TCX file, also gzip-compressed. Tracks read from them are kept
  in the browser, in the cache `wornways-host-tracks`, until the activity's `version` changes or it
  leaves the list. A host with a login deletes that cache at logout.
- **Making videos elsewhere.** With `rendering`, Render asks whether to make the video now, on the
  device, or in the background, where the host makes it, with the CLI for example. The settings
  handed over are the ones in [render-settings.md](render-settings.md). A video made elsewhere looks
  the same only with the same version of Wornways; `about` can say why it is off.
- **Errors** thrown by the host's functions are shown to the person: their messages are for them.

The frame needs what the site needs: HTTPS, and a policy that lets it reach
`https://tiles.openfreemap.org`, show `blob:` pictures and videos, and start workers.
