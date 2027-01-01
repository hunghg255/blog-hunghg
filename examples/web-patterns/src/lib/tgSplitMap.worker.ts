/// <reference lib="webworker" />
/** Đo từng lần ghi trong worker, để trang không đứng hình và số đo không lẫn việc vẽ. */
import { SplitMap } from './tgSplitMap';

interface Target {
  set(key: number, value: number): unknown;
}

function measure(target: Target, count: number) {
  const slow: { at: number; ms: number }[] = [];
  const startedAt = performance.now();
  let previous = startedAt;
  for (let i = 0; i < count; i++) {
    target.set((i * 2654435761) % 4294967296, i);
    const now = performance.now();
    if (now - previous > 1) slow.push({ at: i, ms: now - previous });
    previous = now;
  }
  return { slow, total: previous - startedAt, worst: Math.max(0, ...slow.map((s) => s.ms)) };
}

self.addEventListener('message', ({ data }: MessageEvent<{ kind: 'native' | 'split'; count: number }>) => {
  const target = data.kind === 'native' ? new Map<number, number>() : new SplitMap<number>();
  self.postMessage({ kind: data.kind, count: data.count, ...measure(target, data.count) });
});
