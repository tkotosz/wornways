// The embedded app's connection to the page around it, opened once when the app starts.

import { askOver, type AskHost } from './ask.ts';
import { PROTOCOL, type Connect, type HostWelcome } from './protocol.ts';

/** The page around the app: what it told of itself, and a way to ask it. */
export type Host = HostWelcome & {
  ask: AskHost;
  /** The channel for the worker, to hand over once. */
  forWorker: MessagePort;
};

/** How long the host may take for its first answer, in milliseconds. */
const PATIENCE_MS = 15_000;

/** Connects to the page around the app. Rejects with a message for the person. */
export async function connectHost(): Promise<Host> {
  if (window.parent === window)
    throw new Error('This is Wornways for use inside another page. Open that page instead.');
  const page = new MessageChannel();
  const worker = new MessageChannel();
  const connect: Connect = { type: 'wornways-connect', protocol: PROTOCOL };
  window.parent.postMessage(connect, location.origin, [page.port2, worker.port2]);
  const ask = askOver(page.port1);
  const late = new Promise<never>((_, reject) =>
    setTimeout(
      () => reject(new Error('The page around Wornways does not answer. Reload it.')),
      PATIENCE_MS,
    ),
  );
  return { ...(await Promise.race([ask('welcome', null), late])), ask, forWorker: worker.port1 };
}
