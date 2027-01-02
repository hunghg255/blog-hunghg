import { useEffect, useRef, useState } from 'react';
import { builtinTemplates, recognize, type Point } from '../lib/tgUnistroke';
import { num } from './tgPerf';
import './TgUnistrokeDemo.css';

const WIDTH = 720;
const HEIGHT = 320;
const TEMPLATES = builtinTemplates();

/** Vẽ lại hình chuẩn theo khung của nét tay. */
function drawClean(ctx: CanvasRenderingContext2D, name: string, stroke: Point[]) {
  const xs = stroke.map((p) => p.x);
  const ys = stroke.map((p) => p.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [cx, cy, rx, ry] = [(left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2];
  ctx.beginPath();
  if (name === 'hình tròn') ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  else if (name === 'hình chữ nhật') ctx.roundRect(left, top, rx * 2, ry * 2, 8);
  else if (name === 'mũi tên') {
    // mũi nằm ở điểm xa điểm đầu nhất
    const from = stroke[0];
    const tip = stroke.reduce((best, p) => (Math.hypot(p.x - from.x, p.y - from.y) > Math.hypot(best.x - from.x, best.y - from.y) ? p : best));
    const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(tip.x, tip.y);
    for (const side of [-1, 1]) {
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tip.x - 34 * Math.cos(angle + side * 0.5), tip.y - 34 * Math.sin(angle + side * 0.5));
    }
  } else {
    const count = name === 'ngôi sao' ? 10 : 3;
    for (let i = 0; i < count; i++) {
      const r = count === 10 && i % 2 ? 0.42 : 1;
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(cx + Math.cos(angle) * rx * r, cy + Math.sin(angle) * ry * r);
    }
    ctx.closePath();
  }
  ctx.stroke();
}

export default function TgUnistrokeDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<Point[]>([]);
  const [scores, setScores] = useState<{ name: string; score: number }[]>();
  const [took, setTook] = useState(0);

  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    ctx.lineWidth = 6;
    ctx.lineCap = ctx.lineJoin = 'round';
  }, []);

  const point = (e: React.PointerEvent): Point => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * WIDTH, y: ((e.clientY - box.top) / box.height) * HEIGHT };
  };
  const down = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    canvas.current!.getContext('2d')!.clearRect(0, 0, WIDTH, HEIGHT);
    stroke.current = [point(e)];
  };
  const move = (e: React.PointerEvent) => {
    if (!e.buttons || !stroke.current.length) return;
    const ctx = canvas.current!.getContext('2d')!;
    const last = stroke.current[stroke.current.length - 1];
    const next = point(e);
    stroke.current.push(next);
    ctx.strokeStyle = '#8b8b99';
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
  };
  const up = () => {
    if (stroke.current.length < 8) return;
    const start = performance.now();
    const all = recognize(stroke.current, TEMPLATES);
    setTook(performance.now() - start);
    // mỗi hình có hai mẫu, giữ mẫu điểm cao hơn
    setScores(all.filter((item, i) => all.findIndex(({ name }) => name === item.name) === i));
    if (all[0].score < 0.8) return;
    const ctx = canvas.current!.getContext('2d')!;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = '#ff7a3d';
    drawClean(ctx, all[0].name, stroke.current);
  };

  return (
    <div className='page'>
      <h1>Vẽ nguệch ngoạc, ra hình đẹp</h1>
      <p className='hint'>Vẽ một nét liền: hình tròn, hình chữ nhật, tam giác, ngôi sao hoặc mũi tên.</p>
      <canvas ref={canvas} role='img' aria-label='Khung vẽ' className='tgun' width={WIDTH} height={HEIGHT} onPointerDown={down} onPointerMove={move} onPointerUp={up} />
      {scores && (
        <div className='card'>
          <b>{scores[0].score >= 0.8 ? `Nhận ra: ${scores[0].name}` : 'Không đủ giống hình nào, giữ nguyên nét vẽ'}</b> <span className='muted'>{num(took, 2)} ms</span>
          {scores.map(({ name, score }) => (
            <div key={name} className='tgun-row'>
              <span>{name}</span>
              <i className={score >= 0.8 ? 'ok' : ''} style={{ width: `${Math.max(0, score) * 100}%` }} />
              <em>{num(score, 2)}</em>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
