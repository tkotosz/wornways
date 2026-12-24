// The host's side: a page that shows the embedded app in a frame gives this the frame and
// what the app may ask for. Published with the embedded build as its module "host.js".

import {
  PROTOCOL,
  type Answer,
  type Connect,
  type HostActivity,
  type HostCalls,
  type HostFile,
  type HostRender,
  type HostRendering,
  type Question,
} from './protocol.ts';

export type { HostActivity, HostFile, HostRender, HostRendering } from './protocol.ts';

export type WornwaysHost = {
  /** What to call this page, as in "Close and go back to <name>". */
  name: string;
  /** An activity to open the editor with, by id. */
  activity?: string | null;
  /** The activities that have a route. */
  list(): Promise<HostActivity[]>;
  /** An activity's original file, by its id. */
  file(id: string): Promise<HostFile>;
  /** Leave the app: the person closed it. */
  close(): void;
  /** Given when this page can have videos made: Render then asks where to make them. */
  rendering?: {
    about(): Promise<HostRendering>;
    /** Resolves, once the video is accepted, to a line telling the person what happens now. */
    render(render: HostRender): Promise<string>;
  };
};

/**
 * Answers the app in the frame. Call it before the frame loads the app. An error's message is
 * shown to the person. Returns a function that ends it.
 */
export function serveWornways(frame: HTMLIFrameElement, host: WornwaysHost): () => void {
  let ports: MessagePort[] = [];

  async function answer(question: Question): Promise<HostCalls[Question['call']]['answer']> {
    switch (question.call) {
      case 'welcome':
        return { name: host.name, activity: host.activity ?? null, renders: !!host.rendering };
      case 'list':
        return host.list();
      case 'file':
        return host.file(question.ask);
      case 'rendering':
        if (!host.rendering) throw new Error('Videos cannot be made here.');
        return host.rendering.about();
      case 'render':
        if (!host.rendering) throw new Error('Videos cannot be made here.');
        return host.rendering.render(question.ask);
      case 'close':
        host.close();
        return null;
    }
  }

  function serve(port: MessagePort, outdated: boolean): void {
    port.onmessage = async (event: MessageEvent<Question>) => {
      const { id } = event.data;
      let reply: Answer;
      try {
        if (outdated) throw new Error('Wornways was updated. Reload the page to go on.');
        reply = { id, answer: await answer(event.data) };
      } catch (error) {
        reply = { id, problem: error instanceof Error ? error.message : String(error) };
      }
      const data = 'answer' in reply ? (reply.answer as Partial<HostFile> | null)?.data : null;
      port.postMessage(reply, data instanceof ArrayBuffer ? [data] : []);
    };
  }

  function connected(event: MessageEvent<Partial<Connect> | null>): void {
    if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
    if (event.data?.type !== 'wornways-connect') return;
    // The app was loaded again in its frame: the channels of before are dead.
    for (const port of ports) port.close();
    ports = [...event.ports];
    for (const port of ports) serve(port, event.data.protocol !== PROTOCOL);
  }

  addEventListener('message', connected);
  return () => {
    removeEventListener('message', connected);
    for (const port of ports) port.close();
    ports = [];
  };
}
