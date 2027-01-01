import { useLayoutEffect, useRef, useState } from 'react';
import { measureLines, snapEdges, textBackgroundPath } from '../lib/tgTextBackground';
import './TgTextBackgroundDemo.css';

const PAD = 14;

export default function TgTextBackgroundDemo() {
  const box = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState('Đà Lạt\nsáng nay sương mù\nđẹp quá');
  const [width, setWidth] = useState(420);
  const [align, setAlign] = useState<'left' | 'center' | 'right'>('center');
  const [radius, setRadius] = useState(14);
  const [snap, setSnap] = useState(true);
  const [path, setPath] = useState({ rounded: '', naive: [] as { x: number; y: number; w: number; h: number }[] });

  useLayoutEffect(() => {
    const update = () => {
      if (!textRef.current || !box.current) return;
      const lines = measureLines(textRef.current, box.current, PAD);
      setPath({
        rounded: textBackgroundPath(snap ? snapEdges(lines, 14) : lines, radius),
        naive: lines.map((line) => ({ x: line.left, y: line.top, w: line.right - line.left, h: line.bottom - line.top })),
      });
    };
    update();
    const observer = new ResizeObserver(update); // đổi cỡ khung hay font tải xong thì đo lại
    observer.observe(textRef.current!.parentElement!);
    return () => observer.disconnect();
  }, [text, width, align, radius, snap]);

  const caption = (content: React.ReactNode, ref?: React.Ref<HTMLDivElement>, spanRef?: React.Ref<HTMLSpanElement>) => (
    <div className='tgtb-photo' ref={ref}>
      <svg aria-hidden='true'>{content}</svg>
      <p style={{ width, textAlign: align }}>
        <span ref={spanRef}>{text}</span>
      </p>
    </div>
  );

  return (
    <div className='page'>
      <h1>Nền chữ bo cả góc lõm</h1>
      <div className='toolbar'>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label='Chữ' className='tgtb-input' />
        <div>
          <label className='switch'>
            Bề rộng
            <input type='range' min={160} max={560} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
          </label>
          <br />
          <label className='switch'>
            Bo góc
            <input type='range' min={0} max={30} value={radius} onChange={(e) => setRadius(Number(e.target.value))} />
          </label>
        </div>
        <select value={align} onChange={(e) => setAlign(e.target.value as typeof align)} aria-label='Căn lề'>
          <option value='left'>Căn trái</option>
          <option value='center'>Căn giữa</option>
          <option value='right'>Căn phải</option>
        </select>
        <label className='switch'>
          <input type='checkbox' checked={snap} onChange={(e) => setSnap(e.target.checked)} /> Gộp mép lệch ít
        </label>
      </div>
      <div className='tgtb-pair'>
        <div>
          <p className='hint'>Một đường duy nhất ôm cả khối</p>
          {caption(<path d={path.rounded} />, box, textRef)}
        </div>
        <div>
          <p className='hint'>Mỗi dòng một hình chữ nhật bo góc</p>
          {caption(path.naive.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx={Math.min(radius, r.h / 2)} />))}
        </div>
      </div>
    </div>
  );
}
