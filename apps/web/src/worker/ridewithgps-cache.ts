// The Ride with GPS tracks downloaded so far, kept in the browser while the account is
// connected (see track-cache.ts). A trip's version is when it last changed. Clearing happens
// on disconnect.

import { createTrackCache } from './track-cache.ts';

export const rideWithGpsTracks = createTrackCache('wornways-rwgps-tracks', 'wornways-rwgps-cache');
