/**
 * The largest file Chrome hands to the share sheet: 50 MiB in total. A larger file fails with
 * "Permission denied", and `navigator.canShare` does not check the size.
 */
export const SHARE_LIMIT_BYTES = 50 * 1024 * 1024;

/**
 * The size a long video is made for, so it can still be shared: below the limit, as the
 * encoder's bitrate is an aim and a video can come out a little larger.
 */
export const SHARE_TARGET_BYTES = 45_000_000;
