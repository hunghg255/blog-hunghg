import { useEffect, useRef, useState } from 'react';
import { createSpoiler } from '../lib/tgSpoiler';
import { Stat } from './shared';
import './TgSpoilerDemo.css';

const TEXT = 'Hung thủ là ông quản gia, và con mèo biết chuyện đó từ đầu phim.';

export default function TgSpoilerDemo() {
  const [count, setCount] = useState(6000);
  const [round, setRound] = useState(0);
  const [fps, setFps] = useState(0);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = requestAnimationFrame(function tick() {
      frames++;
      const now = performance.now();
      if (now - last >= 1000) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className='page'>
      <h1>Hạt tự sống trên GPU</h1>
      <p className='hint'>Bấm vào đám hạt để mở, lỗ hổng toả ra từ đúng chỗ bấm. Tăng số hạt lên và nhìn khung hình mỗi giây.</p>
      <div className='toolbar'>
        <label className='switch'>
          {count.toLocaleString('vi-VN')} hạt
          <input type='range' min={1000} max={120000} step={1000} value={count} onChange={(e) => setCount(Number(e.target.value))} />
        </label>
        <button className='primary' onClick={() => setRound((n) => n + 1)}>
          Che lại
        </button>
      </div>
      <Spoiler key={`${round}-${count}`} count={count} onUnsupported={() => setSupported(false)} />
      <div className='stats'>
        <Stat label='khung hình mỗi giây' value={fps || '…'} />
        <Stat label='byte JavaScript gửi sang GPU mỗi khung' value='< 100' />
      </div>
      {!supported && <p className='err'>Trình duyệt này không có WebGL2, chữ được che bằng một lớp mờ.</p>}
    </div>
  );
}

function Spoiler({ count, onUnsupported }: { count: number; onUnsupported: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof createSpoiler>>(undefined);
  const [hole, setHole] = useState<{ x: number; y: number }>();

  useEffect(() => {
    engine.current = createSpoiler(canvasRef.current!, { count, color: [0.72, 0.74, 0.8] });
    if (!engine.current) onUnsupported();
    return () => engine.current?.dispose();
  }, [count, onUnsupported]);

  const reveal = (x: number, y: number) => {
    if (hole) return;
    engine.current?.reveal(x, y);
    setHole({ x, y });
  };

  return (
    <div
      className={`tgsp ${hole ? 'open' : ''}`}
      style={{ '--x': `${hole?.x ?? 0}px`, '--y': `${hole?.y ?? 0}px` } as React.CSSProperties}
      role='button'
      tabIndex={0}
      aria-label={hole ? undefined : 'Nội dung bị che, bấm để mở'}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        reveal(e.clientX - box.left, e.clientY - box.top);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') reveal(e.currentTarget.clientWidth / 2, e.currentTarget.clientHeight / 2);
      }}
    >
      <p aria-hidden={!hole}>{TEXT}</p>
      <canvas ref={canvasRef} />
    </div>
  );
}
