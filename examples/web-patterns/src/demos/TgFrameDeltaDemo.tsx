import { useEffect, useRef, useState } from 'react';
import { deflate, DeltaPlayer, encodeDeltas, inflate, maxError } from '../lib/tgFrameDelta';
import { Stat } from './shared';
import { Bars, num, useRun, type Bar } from './tgPerf';
import './TgFrameDeltaDemo.css';

const SIZE = 160;
const COUNT = 60;
const FRAME_BYTES = SIZE * SIZE * 4;

/** Sticker tự vẽ: mặt tròn lắc lư, chớp mắt, sáng dần lên rất chậm. */
function makeFrames() {
  const ctx = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true })!;
  return Array.from({ length: COUNT }, (_, f) => {
    const t = (f / COUNT) * Math.PI * 2;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.save();
    ctx.translate(80, 84 + Math.sin(t * 2) * 8);
    ctx.rotate(Math.sin(t) * 0.25);
    const fill = ctx.createRadialGradient(-20, -24, 6, 0, 0, 62);
    fill.addColorStop(0, `hsl(48 100% ${66 + 8 * Math.sin(t / 2)}%)`);
    fill.addColorStop(1, '#ff8a3d');
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#3b1d0c';
    const eye = f % 30 > 26 ? 1.5 : 9;
    for (const x of [-20, 20]) {
      ctx.beginPath();
      ctx.ellipse(x, -10, 6, eye, 0, 0, 7);
      ctx.fill();
    }
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#3b1d0c';
    ctx.beginPath();
    ctx.arc(0, 8, 26, 0.35, Math.PI - 0.35);
    ctx.stroke();
    ctx.restore();
    return new Uint8ClampedArray(ctx.getImageData(0, 0, SIZE, SIZE).data);
  });
}

const sum = (sizes: number[]) => sizes.reduce((a, b) => a + b, 0);
const kb = (bytes: number) => `${num(bytes / 1000, 0)} KB`;

export default function TgFrameDeltaDemo() {
  const [step, setStep] = useState(8);
  const [bars, setBars] = useState<Bar[]>([]);
  const [info, setInfo] = useState<{ closed: number; open: number; ms: number }>();
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const players = useRef<DeltaPlayer[]>([]);
  const frames = useRef<Uint8ClampedArray[]>([]);

  const { busy, button } = useRun(async () => {
    frames.current = makeFrames();
    const all = new Uint8Array(FRAME_BYTES * COUNT);
    frames.current.forEach((frame, i) => all.set(frame, i * FRAME_BYTES));
    const separate = await Promise.all(frames.current.map((frame) => deflate(new Uint8Array(frame))));
    const packed = await Promise.all(
      [true, false].map((closedLoop) => deflate(new Uint8Array(encodeDeltas(frames.current, { step, closedLoop }).buffer))),
    );
    // dựng lại từ bản nén, đúng như lúc đọc cache
    const made = await Promise.all(packed.map(async (bytes) => new DeltaPlayer(new Int8Array((await inflate(bytes)).buffer), FRAME_BYTES, step)));
    const errors = made.map((player) => Math.max(...frames.current.map((frame) => maxError(player.next(), frame))));
    const start = performance.now();
    for (let i = 0; i < COUNT; i++) made[0].next();
    setInfo({ closed: errors[0], open: errors[1], ms: (performance.now() - start) / COUNT });
    players.current = made;
    setBars([
      { label: 'thô', value: all.length, text: kb(all.length), tone: 'err' },
      { label: 'nén từng khung', value: sum(separate.map((bytes) => bytes.length)), text: kb(sum(separate.map((bytes) => bytes.length))) },
      { label: 'nén phần chênh lệch', value: packed[0].length, text: kb(packed[0].length), tone: 'ok' },
    ]);
  });

  useEffect(() => {
    let index = 0;
    const timer = setInterval(() => {
      const made = players.current;
      if (!made.length) return;
      if (index === 0) made.forEach((player) => player.rewind());
      [frames.current[index], ...made.map((player) => player.next())].forEach((pixels, i) =>
        canvases.current[i]?.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), SIZE, SIZE), 0, 0),
      );
      index = (index + 1) % COUNT;
    }, 33);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className='page'>
      <h1>Cache {COUNT} khung hình của một sticker</h1>
      <p className='hint'>Bấm Nén, rồi nhìn ảnh bên phải: chỉ cần so sai khung là hình bẩn dần theo thời gian.</p>
      <div className='toolbar'>
        <label className='switch'>
          Làm tròn theo bội của {step}
          <input type='range' min={2} max={32} step={2} value={step} onChange={(e) => setStep(Number(e.target.value))} disabled={busy} />
        </label>
        {button('Nén')}
      </div>
      <div className='tgfd'>
        {['gốc', 'so với khung sẽ dựng được', 'so với khung gốc'].map((label, i) => (
          <figure key={label}>
            <canvas ref={(el) => void (canvases.current[i] = el)} width={SIZE} height={SIZE} />
            <figcaption>{label}</figcaption>
          </figure>
        ))}
      </div>
      {info && (
        <div className='stats'>
          <Stat label='sai lớn nhất, cách đúng' value={info.closed} />
          <Stat label='sai lớn nhất, cách hỏng' value={info.open} />
          <Stat label='dựng một khung' value={`${num(info.ms, 2)} ms`} />
        </div>
      )}
      {bars.length > 0 && <Bars bars={bars} title={`${COUNT} khung ${SIZE}×${SIZE}`} />}
    </div>
  );
}
