import { useEffect, useRef, useState } from 'react';
import { LayoutWatch } from '../lib/tgLayoutWatch';
import { Stat } from './shared';
import { num } from './tgPerf';
import './TgLayoutWatchDemo.css';

const EMOJI = 400;
const SPARKLES = 120;
const FACES = ['😀', '🎉', '🔥', '🥳', '💙', '🍀', '⚡', '🌸'];

export default function TgLayoutWatchDemo() {
  const root = useRef<HTMLDivElement>(null);
  const [watching, setWatching] = useState(false);
  const [wide, setWide] = useState(false);
  const [stats, setStats] = useState({ perSecond: 0, cost: 0 });

  useEffect(() => {
    const el = root.current!;
    const marks = [...el.querySelectorAll<HTMLElement>('[data-emoji]')];
    const canvas = el.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const watch = new LayoutWatch(el);
    let places: { x: number; y: number }[] = [];
    let measured = 0;
    let spent = 0;
    let frames = 0;
    let since = performance.now();
    let frame = 0;

    const read = () => {
      const origin = canvas.getBoundingClientRect();
      if (canvas.width !== Math.round(origin.width) || canvas.height !== Math.round(origin.height)) {
        canvas.width = origin.width;
        canvas.height = origin.height;
      }
      places = marks.map((mark) => {
        const box = mark.getBoundingClientRect();
        return { x: box.x - origin.x, y: box.y - origin.y };
      });
      measured++;
    };

    const loop = (now: number) => {
      const start = performance.now();
      if (watching) watch.measure(read);
      else read();
      spent += performance.now() - start;
      frames++;
      // vẽ emoji lên canvas chung, mỗi con nhún một nhịp
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = '17px serif';
      ctx.textBaseline = 'top';
      places.forEach(({ x, y }, i) => ctx.fillText(FACES[i % FACES.length], x, y + Math.sin(now / 180 + i) * 2.5));
      if (now - since > 1000) {
        setStats({ perSecond: (measured * 1000) / (now - since), cost: spent / frames });
        measured = spent = frames = 0;
        since = now;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      watch.stop();
    };
  }, [watching]);

  return (
    <div className='page'>
      <h1>{EMOJI} emoji động phải vẽ đúng chỗ của chúng</h1>
      <p className='hint'>Emoji được vẽ trên một canvas phủ lên đoạn chữ, nên mỗi khung hình đều cần biết từng con đang ở đâu.</p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={watching} onChange={(e) => setWatching(e.target.checked)} />
          Chỉ đo khi có gì làm bố cục đổi
        </label>
        <button onClick={() => setWide(!wide)}>Đổi bề rộng (có chuyển động)</button>
      </div>
      <div className='stats'>
        <Stat label='lần đo mỗi giây' value={num(stats.perSecond)} />
        <Stat label='thời gian đo mỗi khung' value={`${num(stats.cost, 2)} ms`} />
      </div>
      <div className='tglw' aria-hidden ref={root} style={{ width: wide ? '100%' : '82%' }}>
        <canvas />
        <p>
          {Array.from({ length: EMOJI }, (_, i) => (
            <span key={i}>
              {i % 3 === 0 ? 'chúc mừng ' : i % 5 === 0 ? 'năm mới vui vẻ ' : ''}
              <i data-emoji />{' '}
            </span>
          ))}
        </p>
        <div className='tglw-sparkles'>
          {Array.from({ length: SPARKLES }, (_, i) => (
            <i key={i} style={{ animationDelay: `${-i * 37}ms` }} />
          ))}
        </div>
      </div>
      <p className='hint'>Hàng chấm đổi màu liên tục bằng CSS. Nó không làm emoji nào nhúc nhích, nhưng buộc trình duyệt tính lại style ở mỗi lần đo.</p>
    </div>
  );
}
