import { useEffect, useRef, useState } from 'react';
import { HeavyParts } from '../lib/tgHeavyParts';
import { Stat } from './shared';
import { mb, num } from './tgPerf';
import './TgHeavyPartsDemo.css';

const ROWS = 2000;
const ROW_HEIGHT = 170;
const HEIGHT = 380;
const WIDTH = 960;
const IMAGE_HEIGHT = 540;
const IMAGE_BYTES = WIDTH * IMAGE_HEIGHT * 4;

class PhotoRow {
  readonly top: number;
  readonly bottom: number;
  bitmap: ImageBitmap | undefined;
  readonly index: number;

  constructor(index: number) {
    this.index = index;
    this.top = index * ROW_HEIGHT;
    this.bottom = this.top + ROW_HEIGHT;
  }
  unload() {
    this.bitmap?.close(); // trả bộ nhớ ngay, không đợi dọn rác
    this.bitmap = undefined;
  }
}

/** Ảnh 960×540 vẽ tại chỗ, thay cho việc tải và giải mã. */
function makePhoto(index: number) {
  const canvas = new OffscreenCanvas(WIDTH, IMAGE_HEIGHT);
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, WIDTH, IMAGE_HEIGHT);
  sky.addColorStop(0, `hsl(${(index * 47) % 360} 70% 60%)`);
  sky.addColorStop(1, `hsl(${(index * 47 + 60) % 360} 65% 30%)`);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, IMAGE_HEIGHT);
  ctx.fillStyle = 'rgb(255 255 255 / 0.9)';
  ctx.font = '700 120px system-ui, sans-serif';
  ctx.fillText(`#${index}`, 60, 320);
  return canvas.transferToImageBitmap();
}

export default function TgHeavyPartsDemo() {
  const box = useRef<HTMLDivElement>(null);
  const rows = useRef<PhotoRow[]>([]);
  const [unload, setUnload] = useState(true);
  const unloadRef = useRef(unload);
  const heavy = useRef(new HeavyParts<PhotoRow>(2));
  const [view, setView] = useState({ from: 0, to: 3 });
  const [stats, setStats] = useState({ held: 0, peak: 0, decoded: 0 });
  const [auto, setAuto] = useState(false);
  const decoded = useRef(0);

  useEffect(() => {
    const parts = heavy.current;
    rows.current = Array.from({ length: ROWS }, (_, i) => new PhotoRow(i));
    const el = box.current!;
    const sync = () => {
      const from = Math.floor(el.scrollTop / ROW_HEIGHT);
      const to = Math.min(ROWS, Math.ceil((el.scrollTop + HEIGHT) / ROW_HEIGHT));
      for (const row of rows.current.slice(from, to)) {
        if (!row.bitmap) {
          row.bitmap = makePhoto(row.index);
          decoded.current++;
          parts.register(row);
        }
      }
      if (unloadRef.current) parts.scrolled(el.scrollTop, el.scrollTop + HEIGHT);
      setView({ from, to });
      setStats((prev) => ({ held: parts.size, peak: Math.max(prev.peak, parts.size), decoded: decoded.current }));
    };
    sync();
    el.addEventListener('scroll', sync, { passive: true });
    return () => {
      el.removeEventListener('scroll', sync);
      parts.clear();
    };
  }, []);

  useEffect(() => {
    if (!auto) return;
    let frame = 0;
    const end = box.current!.scrollTop + 100 * ROW_HEIGHT; // dừng sau 100 ảnh: không thả thì đã là 200 MB
    const step = () => {
      const el = box.current!;
      el.scrollTop += 60;
      if (el.scrollTop >= end || el.scrollTop + HEIGHT >= ROWS * ROW_HEIGHT - 1) return setAuto(false);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [auto]);

  const reset = (next: boolean) => {
    unloadRef.current = next;
    setUnload(next);
    heavy.current.clear();
    decoded.current = 0;
    box.current!.scrollTop = 0;
    setStats({ held: 0, peak: 0, decoded: 0 });
    box.current!.dispatchEvent(new Event('scroll'));
  };

  return (
    <div className='page'>
      <h1>Chỉ giữ ảnh đã giải mã ở quanh màn hình</h1>
      <p className='hint'>
        {num(ROWS)} dòng, mỗi ảnh 960×540 chiếm {mb(IMAGE_BYTES)} sau khi giải mã. Cuộn 100 ảnh ở hai chế độ rồi so.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={() => setAuto(true)} disabled={auto}>
          {auto ? 'Đang cuộn…' : 'Cuộn qua 100 ảnh'}
        </button>
        <label className='switch'>
          <input type='checkbox' checked={unload} onChange={(e) => reset(e.target.checked)} disabled={auto} />
          Thả phần nặng ngoài 2 màn hình
        </label>
      </div>
      <div className='stats'>
        <Stat label='bộ nhớ ảnh đang giữ' value={mb(stats.held * IMAGE_BYTES)} />
        <Stat label='lúc cao nhất' value={mb(stats.peak * IMAGE_BYTES)} />
        <Stat label='lần giải mã' value={num(stats.decoded)} />
      </div>
      <div className='tghp' ref={box} style={{ height: HEIGHT }}>
        <div style={{ height: ROWS * ROW_HEIGHT }}>
          {rows.current.slice(view.from, view.to).map((row) => (
            <canvas
              key={row.index}
              width={480}
              height={270}
              style={{ top: row.top }}
              ref={(el) => void (el && row.bitmap && el.getContext('2d')!.drawImage(row.bitmap, 0, 0, 480, 270))}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
