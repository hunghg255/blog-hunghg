import { useEffect, useRef, useState } from 'react';
import { placeCanvas, rowsInside, shiftPixels } from '../lib/tgCanvasWindow';
import { Stat } from './shared';
import './TgCanvasWindowDemo.css';

const ROW = 56;
const COLUMNS = 6;
const ROWS = 1500;
const VIEWPORT = 380;
const CONTENT = ROWS * ROW;
const EMOJI = ['😀', '🎉', '🔥', '🐳', '🌸', '🚀', '🍜', '🎈', '⚡', '🍀'];

export default function TgCanvasWindowDemo() {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState({ moves: 0, top: 0, rows: 0, megapixels: 0 });
  const [outline, setOutline] = useState(true);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!scroller || !canvas || !context) return;
    const scratch = document.createElement('canvas');
    const dpr = Math.min(2, devicePixelRatio || 1);
    const width = scroller.clientWidth;
    let current = placeCanvas({ contentHeight: CONTENT, viewportHeight: VIEWPORT, scrollTop: 0, currentTop: 0 });
    let moves = 0;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(current.height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${current.height}px`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = '28px system-ui';

    const draw = (time: number) => {
      const { first, last } = rowsInside(current, ROW, ROWS);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, current.height);
      for (let row = first; row <= last; row++) {
        for (let column = 0; column < COLUMNS; column++) {
          const index = row * COLUMNS + column;
          const wobble = Math.sin(time / 260 + index) * 4;
          context.fillText(
            EMOJI[(index * 7) % EMOJI.length],
            ((column + 0.5) * width) / COLUMNS,
            (row + 0.5) * ROW - current.top + wobble,
          );
        }
      }
      return last - first + 1;
    };

    const onScroll = () => {
      const next = placeCanvas({
        contentHeight: CONTENT,
        viewportHeight: VIEWPORT,
        scrollTop: scroller.scrollTop,
        currentTop: current.top,
      });
      if (!next.moved) return;
      // dời hình đã vẽ cùng lúc với dời canvas, nên mắt không thấy gì
      shiftPixels(context, Math.round((current.top - next.top) * dpr), scratch);
      canvas.style.transform = `translateY(${next.top}px)`;
      current = next;
      moves++;
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });

    let raf = requestAnimationFrame(function tick(time) {
      draw(time);
      raf = requestAnimationFrame(tick);
    });
    const timer = setInterval(() => {
      const { first, last } = rowsInside(current, ROW, ROWS);
      setView({ moves, top: current.top, rows: last - first + 1, megapixels: (canvas.width * canvas.height) / 1e6 });
    }, 250);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      scroller.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <div className='page tgcw'>
      <h1>Một canvas cho chín nghìn emoji động</h1>
      <p className='hint'>
        Danh sách có {(ROWS * COLUMNS).toLocaleString('vi-VN')} emoji nhưng chỉ một canvas, cao bằng ba lần khung nhìn. Cuộn và
        nhìn số lần canvas phải dời.
      </p>
      <div className='toolbar'>
        <button onClick={() => scrollerRef.current?.scrollBy({ top: 2000, behavior: 'smooth' })}>Cuộn 2.000px</button>
        <button onClick={() => scrollerRef.current?.scrollTo({ top: CONTENT })}>Xuống cuối</button>
        <button onClick={() => scrollerRef.current?.scrollTo({ top: 0 })}>Về đầu</button>
        <label className='switch'>
          <input type='checkbox' checked={outline} onChange={(e) => setOutline(e.target.checked)} /> Viền canvas
        </label>
      </div>
      <div className='stats'>
        <Stat label='số lần dời canvas' value={view.moves} />
        <Stat label='canvas bắt đầu ở' value={`${view.top.toLocaleString('vi-VN')}px`} />
        <Stat label='hàng đang vẽ' value={`${view.rows}/${ROWS.toLocaleString('vi-VN')}`} />
        <Stat label='cỡ canvas' value={`${view.megapixels.toFixed(1)} MP`} />
      </div>
      <div ref={scrollerRef} className='tgcw-scroller' style={{ height: VIEWPORT }} tabIndex={0} aria-label='Danh sách emoji'>
        <div style={{ height: CONTENT, position: 'relative' }}>
          <canvas ref={canvasRef} className={outline ? 'outline' : ''} />
        </div>
      </div>
    </div>
  );
}
