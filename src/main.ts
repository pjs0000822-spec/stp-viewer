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

import { registerServiceWorker, takeUpdateNotice } from './pwa';

const sw = registerServiceWorker(() => !!window.__stp?.ctx);
window.__stp = createApp(document.querySelector<HTMLDivElement>('#app')!, {
  beforeOpen: sw.beforeOpen,
  notice: takeUpdateNotice() ? '새 버전으로 바뀌었습니다. 파일을 다시 열어 주세요.' : undefined,
});
