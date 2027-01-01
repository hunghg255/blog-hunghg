import { useEffect, useRef, useState } from 'react';
import { drawLayout, LayoutQueue, layoutText, type LayoutInput, type TextLayout } from '../lib/tgTextLayout';
import { Bars, ms, num, useRun, type Bar } from './tgPerf';
import './TgTextLayoutDemo.css';

const COUNT = 3000;
const HEIGHT = 240;
const WORDS = 'sáng nay mình thử lại bản mới thấy cuộn mượt hơn hẳn nhưng lúc mở chat dài vẫn khựng một nhịp chắc do đo chữ cả nghìn tin cùng lúc'.split(' ');
const texts = Array.from({ length: COUNT }, (_, i) => Array.from({ length: 10 + ((i * 37) % 70) }, (_, k) => WORDS[(i * 5 + k * 7) % WORDS.length]).join(' '));

export default function TgTextLayoutDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const queue = useRef<LayoutQueue | null>(null);
  const [width, setWidth] = useState(320);
  const [bars, setBars] = useState<Bar[]>([]);
  const [note, setNote] = useState('');
  const pass = useRef(0);

  useEffect(() => {
    const made = new LayoutQueue();
    queue.current = made;
    return () => made.close();
  }, []);

  const draw = (layouts: TextLayout[]) => {
    const el = canvas.current!;
    el.width = el.clientWidth * devicePixelRatio;
    el.height = HEIGHT * devicePixelRatio;
    const ctx = el.getContext('2d')!;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    let y = 8;
    for (const layout of layouts) {
      if (y > HEIGHT) break;
      ctx.fillStyle = '#2b5278';
      ctx.beginPath();
      ctx.roundRect(8, y, layout.width + 20, layout.height + 12, 12);
      ctx.fill();
      ctx.fillStyle = '#fff';
      drawLayout(ctx, layout, 18, y + 6);
      y += layout.height + 20;
    }
  };

  const { button } = useRun(async () => {
    // mỗi lần đo đổi bề rộng một chút, để cache bề rộng chữ của trình duyệt không giúp lần sau
    const inputs = (): LayoutInput[] => texts.map((text) => ({ text, font: `${15 + (++pass.current % 7) * 0.01}px sans-serif`, lineHeight: 20, maxWidth: width }));
    let longest = 0;
    let previous = performance.now();
    let frame = requestAnimationFrame(function watch(now) {
      longest = Math.max(longest, now - previous);
      previous = now;
      frame = requestAnimationFrame(watch);
    });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 120));
    const stall = async (job: () => Promise<void> | void) => {
      await settle();
      longest = 0;
      const start = performance.now();
      await job();
      const time = performance.now() - start;
      await settle();
      return { time, longest };
    };
    await queue.current!.compute(inputs().slice(0, 1)); // worker khởi động xong mới đo
    const main = await stall(() => {
      const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
      draw(inputs().map((input) => layoutText(ctx, input)));
    });
    const worker = await stall(async () => {
      const layouts = await queue.current!.compute(inputs());
      if (layouts) draw(layouts);
    });
    cancelAnimationFrame(frame);
    setBars([
      { label: 'tính trên luồng chính', value: main.longest, tone: 'err' },
      { label: 'tính trong worker', value: worker.longest, tone: 'ok' },
    ]);
    setNote(`Tổng thời gian tới khi có chữ: ${ms(main.time)} so với ${ms(worker.time)}. Con số này lên xuống tuỳ máy, còn hai thanh ở trên thì không.`);
  });

  return (
    <div className='page'>
      <h1>Tính bố cục {num(COUNT)} tin nhắn</h1>
      <p className='hint'>Nhìn chấm tròn đang chạy lúc bấm Đo: nó khựng lại khi luồng chính bận.</p>
      <div className='tgtl-track'>
        <i />
      </div>
      <div className='toolbar'>
        <label className='switch'>
          Bề rộng {width}
          <input type='range' min={160} max={520} step={10} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
        </label>
        {button()}
      </div>
      {bars.length > 0 && <Bars bars={bars} title='Khoảng đứng dài nhất giữa hai khung hình' />}
      {note && <p className='hint'>{note}</p>}
      <canvas ref={canvas} style={{ width: '100%', height: HEIGHT, display: 'block' }} />
    </div>
  );
}
