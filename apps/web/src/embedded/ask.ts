// The app's side of a channel to its host: asks a question and waits for its answer. The
// page and the worker each have one.

import type { Answer, HostCall, HostCalls, Question } from './protocol.ts';

/** The host said no, or could not; its message is for the person. */
export class HostError extends Error {}

export type AskHost = <K extends HostCall>(
  call: K,
  ask: HostCalls[K]['ask'],
) => Promise<HostCalls[K]['answer']>;

export function askOver(port: MessagePort): AskHost {
  const waiting = new Map<number, (answer: Answer) => void>();
  let nextId = 1;
  port.onmessage = (event: MessageEvent<Answer>) => {
    waiting.get(event.data.id)?.(event.data);
    waiting.delete(event.data.id);
  };
  return (call, ask) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, (answer) => {
        if ('problem' in answer) reject(new HostError(answer.problem));
        else resolve(answer.answer as HostCalls[typeof call]['answer']);
      });
      port.postMessage({ id, call, ask } as Question);
    });
}
