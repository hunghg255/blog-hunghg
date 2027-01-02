/// <reference lib="webworker" />
import { layoutText, type LayoutInput } from './tgTextLayout';

const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;

self.addEventListener('message', ({ data }: MessageEvent<{ job: number; inputs: LayoutInput[] }>) => {
  self.postMessage({ job: data.job, layouts: data.inputs.map((input) => layoutText(ctx, input)) });
});
