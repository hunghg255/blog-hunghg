/// <reference lib="webworker" />
/** Worker "giải mã": tạo một khung ảnh mỗi 33ms rồi gửi đi. Gửi thẳng qua port, hoặc qua luồng chính để so sánh. */
import { createFrameSender, type PortLike } from './tgWorkerPipe';

const SIZE = 96;
const scope = self as unknown as DedicatedWorkerGlobalScope;
let sender: ReturnType<typeof createFrameSender> | undefined;
let index = 0;

function decodeFrame(frame: number) {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  const angle = (frame / 60) * Math.PI * 2;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = x - SIZE / 2;
      const dy = y - SIZE / 2;
      const distance = Math.hypot(dx, dy);
      const arm = Math.cos(Math.atan2(dy, dx) * 3 - angle * 3 + distance / 9);
      const offset = (y * SIZE + x) * 4;
      pixels[offset] = 42 + 200 * Math.max(0, arm);
      pixels[offset + 1] = 171 - 60 * arm;
      pixels[offset + 2] = 238;
      pixels[offset + 3] = distance < SIZE / 2 - 2 ? 255 : 0;
    }
  }
  return pixels.buffer as ArrayBuffer;
}

scope.addEventListener('message', (event: MessageEvent) => {
  if (event.data.kind === 'connect') sender = createFrameSender(event.data.port as MessagePort as PortLike);
  // đường vòng: coi luồng chính là "port"
  if (event.data.kind === 'relay') sender = createFrameSender(scope as unknown as PortLike);
});

setInterval(() => {
  if (sender?.canSend()) sender.send(index, decodeFrame(index), Date.now());
  index++;
}, 33);
