// The embedded app's start: the same app, with the page around it as the only source of
// activities. Nothing is installed, and no service worker is registered: that is the host's.

import { createApp } from 'vue';
import App from '../App.vue';
import { EngineClient } from '../engine-client.ts';
import '../style.css';
import { connectHost } from './connect.ts';

const worker = new Worker(new URL('../worker/worker.ts', import.meta.url), { type: 'module' });

try {
  createApp(App, { engine: new EngineClient(worker), host: await connectHost() }).mount('#app');
} catch (error) {
  const problem = document.createElement('p');
  problem.className = 'error unconnected';
  problem.setAttribute('role', 'alert');
  problem.textContent = error instanceof Error ? error.message : String(error);
  document.querySelector('#app')!.append(problem);
}
