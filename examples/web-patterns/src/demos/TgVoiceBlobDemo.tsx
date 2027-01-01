import { useEffect, useRef, useState } from 'react';
import { SmoothLevel, VoiceBlob } from '../lib/tgVoiceBlob';
import './TgVoiceBlobDemo.css';

export default function TgVoiceBlobDemo() {
  const big = useRef<SVGPathElement>(null);
  const small = useRef<SVGPathElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [auto, setAuto] = useState(true);
  const [smooth, setSmooth] = useState(true);
  const [handles, setHandles] = useState(false);
  const manual = useRef(0.2);
  const dots = useRef<SVGPathElement>(null);

  useEffect(() => {
    const blobs = [new VoiceBlob({ points: 9, minRadius: 88, maxRadius: 104 }), new VoiceBlob({ points: 8, minRadius: 74, maxRadius: 86 })];
    const level = new SmoothLevel();
    let last = performance.now();
    let nextSample = 0;
    let raw = 0;
    let raf = requestAnimationFrame(function tick() {
      const now = performance.now();
      const delta = Math.min(50, now - last);
      last = now;
      // micro thật báo âm lượng khoảng mỗi 100ms, và số đó nhảy lung tung
      if (now > nextSample) {
        nextSample = now + 100;
        const speaking = Math.sin(now / 900) > -0.3;
        raw = auto ? (speaking ? 0.25 + Math.random() * 0.75 : Math.random() * 0.06) : manual.current;
        level.set(raw);
      }
      const value = smooth ? level.update(delta) : (level.value = raw);
      for (const blob of blobs) blob.update(delta, value);
      const path = blobs[0].path(150, 150, 1 + value * 0.28);
      big.current?.setAttribute('d', path);
      small.current?.setAttribute('d', blobs[1].path(150, 150, 1 + value * 0.2));
      if (dots.current) {
        const points = [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)];
        dots.current.setAttribute('d', points.map(([, x, y]) => `M${x} ${y}h0`).join(''));
      }
      if (bar.current) bar.current.style.width = `${value * 100}%`;
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [auto, smooth]);

  return (
    <div className='page'>
      <h1>Đốm sáng theo giọng nói</h1>
      <p className='hint'>Âm lượng ở đây là giả lập, trang không xin dùng micro.</p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Giả giọng nói
        </label>
        <label className='switch'>
          Âm lượng
          <input type='range' min={0} max={1} step={0.01} defaultValue={0.2} disabled={auto} onChange={(e) => (manual.current = Number(e.target.value))} />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={smooth} onChange={(e) => setSmooth(e.target.checked)} /> Làm mượt âm lượng
        </label>
        <label className='switch'>
          <input type='checkbox' checked={handles} onChange={(e) => setHandles(e.target.checked)} /> Hiện điểm điều khiển
        </label>
      </div>
      <svg className='tgvb' viewBox='0 0 300 300' role='img' aria-label='nút micro với hai đốm sáng'>
        <path ref={big} className='big' />
        <path ref={small} className='small' />
        <circle cx='150' cy='150' r='62' />
        <path className='mic' d='M150 124a11 11 0 0 1 11 11v14a11 11 0 0 1-22 0v-14a11 11 0 0 1 11-11M130 149a20 20 0 0 0 40 0M150 169v10' />
        {handles && <path ref={dots} className='dots' />}
      </svg>
      <div className='tgvb-level'>
        <i ref={bar} />
      </div>
    </div>
  );
}
