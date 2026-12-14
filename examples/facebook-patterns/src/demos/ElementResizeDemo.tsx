import { useEffect, useRef, useState } from 'react';
import { createResizeEmitter, type ResizeMode, type Size } from '../lib/elementResize';
import { Log, Stat, useLog } from './shared';
import './ElementResizeDemo.css';

interface Counter {
  raw: number;
  calls: number;
  size: Size | null;
}

const empty: Counter = { raw: 0, calls: 0, size: null };

export default function ElementResizeDemo() {
  const { lines, add, clear } = useLog(30);
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(70);
  const [counts, setCounts] = useState<Record<ResizeMode, Counter>>({ observer: empty, iframe: empty });
  const [staticPos, setStaticPos] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const emitters: ReturnType<typeof createResizeEmitter>[] = [];
    setError(null);
    for (const mode of ['observer', 'iframe'] as ResizeMode[]) {
      if (mode === 'observer' && typeof ResizeObserver !== 'function') continue;
      try {
        const em = createResizeEmitter(el, mode);
        em.subscribe((size) => setCounts((c) => ({ ...c, [mode]: { raw: em.rawCount(), calls: c[mode].calls + 1, size } })));
        emitters.push(em);
      } catch (e) {
        setError((e as Error).message);
        add(`${mode}: ${(e as Error).message}`, 'err');
      }
    }
    return () => emitters.forEach((em) => em.destroy());
  }, [staticPos, add]);

  function animate() {
    // Đổi cỡ liên tục trong khoảng một giây: mỗi khung hình nhiều nhất một callback.
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min((t - start) / 1000, 1);
      setWidth(Math.round(40 + 55 * Math.sin(k * Math.PI)));
      if (k < 1) requestAnimationFrame(step);
      else add('hoạt ảnh xong, so số sự kiện gốc với số callback', 'muted');
    };
    requestAnimationFrame(step);
  }

  const row = (mode: ResizeMode, label: string) => (
    <div className='rz-row'>
      <b>{label}</b>
      <Stat label='sự kiện gốc' value={counts[mode].raw} />
      <Stat label='callback sau khi gộp' value={counts[mode].calls} />
      <Stat label='kích thước' value={counts[mode].size ? `${counts[mode].size!.width}×${counts[mode].size!.height}` : '–'} />
    </div>
  );

  return (
    <div className='page rz-demo'>
      <h1>Biết khi nào một phần tử đổi kích thước</h1>
      <div className='toolbar'>
        <label className='rz-range'>
          rộng {width}%
          <input type='range' min={30} max={100} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
        </label>
        <button className='btn' onClick={animate}>
          Chạy hoạt ảnh 1 giây
        </button>
        <label className='switch'>
          <input type='checkbox' checked={staticPos} onChange={(e) => setStaticPos(e.target.checked)} /> để position: static
        </label>
      </div>
      <div ref={boxRef} className='rz-box' style={{ width: `${width}%`, position: staticPos ? 'static' : 'relative' }}>
        Kéo góc dưới bên phải để đổi cỡ. Một iframe trong suốt phủ kín khung này; mỗi lần khung đổi cỡ, cửa sổ của iframe bắn sự kiện resize.
      </div>
      {error && <p className='rz-err'>{error}</p>}
      {row('observer', 'ResizeObserver')}
      {row('iframe', 'iframe ẩn (cách cũ)')}
      <p className='hint'>Cả hai đều gộp về một lần mỗi khung hình bằng requestAnimationFrame, như ElementResizeEmitter của Facebook.</p>
      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
