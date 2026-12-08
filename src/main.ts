import './ui/styles.css';
import { createApp, type GestureLogEntry } from './ui/app';
import type { ModelCtx } from './measure/context';
import type { Annotations } from './view/annotations';
import type { Viewer } from './view/scene';

export type { GestureLogEntry };

declare global {
  interface Window {
    /** e2e 테스트용 */
    __stp?: {
      viewer: Viewer;
      ctx: ModelCtx | null;
      annotations: Annotations;
      setMeasuring(on: boolean): void;
      isMeasuring(): boolean;
      gestureLog: GestureLogEntry[];
      openFile(file: File): Promise<void>;
    }
  }
}

window.__stp = createApp(document.querySelector<HTMLDivElement>('#app')!);

import { registerServiceWorker } from './pwa';
registerServiceWorker(() => !!window.__stp?.ctx);
