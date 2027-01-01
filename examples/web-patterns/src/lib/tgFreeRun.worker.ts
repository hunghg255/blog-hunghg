/// <reference lib="webworker" />
/** Worker giữ đồng hồ animation và tự vẽ. Chỉ trả lời khi được hỏi, hoặc gửi từng khung ở chế độ để so sánh. */
import { estimateFrame, nextFrame, type Playback } from './tgFreeRunClock';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let context: OffscreenCanvasRenderingContext2D | null = null;
let playback: Playback | undefined;
let frame = 0;
let notifyEachFrame = false;
let dueAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function draw() {
  if (!context || !playback) return;
  const { width, height } = context.canvas;
  const progress = (frame - playback.minFrame) / (playback.maxFrame - playback.minFrame);
  context.clearRect(0, 0, width, height);
  context.lineWidth = 10;
  context.strokeStyle = '#2aabee';
  context.beginPath();
  context.arc(width / 2, height / 2, width / 2 - 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  context.stroke();
  context.fillStyle = '#8a8a99';
  context.font = '600 30px system-ui';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(frame), width / 2, height / 2);
}

function tick() {
  if (!playback) return;
  frame = nextFrame(frame, playback);
  draw();
  if (notifyEachFrame) scope.postMessage({ kind: 'frame', frame });
  arm();
}

function arm() {
  if (!playback) return;
  // hẹn theo mốc chứ không theo "bây giờ + interval", để sai số của setTimeout không cộng dồn
  dueAt = Math.max(Date.now(), dueAt + playback.intervalMs);
  timer = setTimeout(tick, dueAt - Date.now());
}

scope.addEventListener('message', ({ data }: MessageEvent) => {
  if (data.kind === 'canvas') context = (data.canvas as OffscreenCanvas).getContext('2d');
  if (data.kind === 'play') {
    clearTimeout(timer);
    playback = data.playback as Playback;
    notifyEachFrame = data.notifyEachFrame as boolean;
    // Mốc là lúc luồng chính bấm chạy, không phải lúc worker đọc được tin. Worker khởi động mất vài chục mili giây,
    // lấy "bây giờ" làm mốc là hai bên lệch nhau mãi mãi.
    const epoch = { frame: data.frame as number, time: data.time as number };
    frame = estimateFrame(epoch, Date.now(), playback);
    dueAt = epoch.time + Math.floor((Date.now() - epoch.time) / playback.intervalMs) * playback.intervalMs;
    draw();
    arm();
  }
  if (data.kind === 'ask') scope.postMessage({ kind: 'answer', frame, askedAt: Date.now(), tickAt: dueAt - (playback?.intervalMs ?? 0) });
  if (data.kind === 'block') {
    const until = performance.now() + 300;
    while (performance.now() < until);
  }
});
