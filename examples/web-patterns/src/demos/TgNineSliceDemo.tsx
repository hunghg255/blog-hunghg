import { useEffect, useRef, useState } from 'react';
import { drawBox, NineSlice, type BoxStyle } from '../lib/tgNineSlice';
import { Bars, breathe, timed, useRun, type Bar } from './tgPerf';

const WIDTH = 560;
const HEIGHT = 340;
const COUNT = 200;
const style: BoxStyle = { radius: 16, color: '#2b5278', shadowColor: 'rgba(0,0,0,0.55)', shadowBlur: 18, shadowOffsetY: 5, tail: 8 };

const bubbles = Array.from({ length: COUNT }, (_, i) => ({
  x: 20 + (i % 2) * 90,
  y: i * 62,
  width: 180 + ((i * 53) % 220),
  height: 34 + (i % 3) * 8,
}));
const TOTAL = COUNT * 62;

export default function TgNineSliceDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [sliced, setSliced] = useState(true);
  const [bars, setBars] = useState<Bar[]>([]);
  const [fps, setFps] = useState(0);
  const slice = useRef<NineSlice>(null);

  const paint = (ctx: CanvasRenderingContext2D, scroll: number, nine: NineSlice | null) => {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    for (const bubble of bubbles) {
      const y = ((bubble.y - scroll + TOTAL) % TOTAL) - 60;
      if (y > HEIGHT + 40) continue;
      if (nine) nine.draw(ctx, bubble.x, y, bubble.width, bubble.height);
      else drawBox(ctx, style, bubble.x, y, bubble.width, bubble.height);
    }
  };

  useEffect(() => {
    slice.current ??= new NineSlice(style, devicePixelRatio);
    const ctx = canvas.current!.getContext('2d')!;
    canvas.current!.width = WIDTH * devicePixelRatio;
    canvas.current!.height = HEIGHT * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    let frame = 0;
    let scroll = 0;
    let count = 0;
    let since = performance.now();
    const loop = (now: number) => {
      paint(ctx, (scroll += 2) % TOTAL, sliced ? slice.current : null);
      count++;
      if (now - since > 500) {
        setFps((count * 1000) / (now - since));
        since = now;
        count = 0;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [sliced]);

  const { button } = useRun(async () => {
    // canvas đọc lại nhiều thì trình duyệt vẽ bằng CPU ngay khi được gọi, nhờ vậy đo được đúng phần vẽ
    const ctx = new OffscreenCanvas(WIDTH, 800).getContext('2d', { willReadFrequently: true })! as unknown as CanvasRenderingContext2D;
    const nine = new NineSlice(style);
    const run = (draw: (x: number, y: number, w: number, h: number) => void) =>
      timed(() => {
        for (const [i, bubble] of bubbles.entries()) draw(bubble.x, (i * 37) % 740, bubble.width, bubble.height);
        ctx.getImageData(0, 0, 1, 1);
      });
    const shadow = run((x, y, w, h) => drawBox(ctx, style, x, y, w, h));
    await breathe();
    const baked = run((x, y, w, h) => nine.draw(ctx, x, y, w, h));
    setBars([
      { label: 'shadowBlur mỗi khung', value: shadow, tone: 'err' },
      { label: 'ảnh chín mảnh', value: baked, tone: 'ok' },
    ]);
  });

  return (
    <div className='page'>
      <h1>Bóng đổ vẽ một lần, kéo giãn mãi</h1>
      <p className='hint'>Hai chế độ phải trông giống hệt nhau. Bật tắt để so mắt, rồi bấm Đo.</p>
      <canvas ref={canvas} style={{ width: '100%', maxWidth: WIDTH, aspectRatio: `${WIDTH} / ${HEIGHT}`, display: 'block', borderRadius: 10, background: '#8fb0a9' }} />
      <div className='toolbar' style={{ marginTop: 12 }}>
        <label className='switch'>
          <input type='checkbox' checked={sliced} onChange={(e) => setSliced(e.target.checked)} />
          Dùng ảnh chín mảnh
        </label>
        {button(`Đo ${COUNT} bong bóng`)}
        <span className='muted'>{Math.round(fps)} khung/giây</span>
      </div>
      {bars.length > 0 && <Bars bars={bars} title={`Vẽ ${COUNT} bong bóng bằng CPU`} />}
    </div>
  );
}
