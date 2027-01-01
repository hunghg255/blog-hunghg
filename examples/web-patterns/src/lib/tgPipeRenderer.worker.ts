/// <reference lib="webworker" />
/** Worker "vẽ": giữ OffscreenCanvas, nhận khung từ port được trao và vẽ. */
import { createFrameReceiver, type FrameMessage, type PortLike } from './tgWorkerPipe';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let context: OffscreenCanvasRenderingContext2D | null = null;
let drawn = 0;
let worstGap = 0;
let lastAt = 0;

function draw(frame: FrameMessage) {
  const pixels = new Uint8ClampedArray(frame.pixels);
  const size = Math.sqrt(pixels.length / 4);
  context?.putImageData(new ImageData(pixels, size, size), 0, 0);
  const now = performance.now();
  if (lastAt) worstGap = Math.max(worstGap, now - lastAt);
  lastAt = now;
  drawn++;
}

scope.addEventListener('message', (event: MessageEvent) => {
  if (event.data.kind === 'canvas') context = (event.data.canvas as OffscreenCanvas).getContext('2d');
  if (event.data.kind === 'connect') createFrameReceiver(event.data.port as MessagePort as PortLike, draw);
});

setInterval(() => {
  scope.postMessage({ kind: 'stats', drawn, worstGap: Math.round(worstGap) });
  drawn = 0;
  worstGap = 0;
}, 1000);
