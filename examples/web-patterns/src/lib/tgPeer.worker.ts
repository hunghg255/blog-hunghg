/// <reference lib="webworker" />
/** "Bên kia" trong demo: giữ khoá sự sống, và vẫn trả lời ping để so sánh hai cách. */
import { holdLifeLock } from './tgPeerLock';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const { name } = holdLifeLock();
scope.postMessage({ kind: 'hello', lock: name });
scope.addEventListener('message', ({ data }: MessageEvent) => {
  if (data.kind === 'ping') scope.postMessage({ kind: 'pong' });
  if (data.kind === 'block') {
    // bận tính toán: vẫn sống nhưng không trả lời ping được
    const until = performance.now() + (data.ms as number);
    while (performance.now() < until);
  }
});
