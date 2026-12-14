import { useEffect, useRef, useState } from 'react';
import { LegacyDimensions, resolveSize, withHeight, withWidth, type Size, type SizeOverrides } from '../lib/aspectLock';
import { Stat } from './shared';

const PRESETS: { label: string; size: Size; firstWidth: number }[] = [
  { label: 'Hoạt hình 300×200', size: { width: 300, height: 200 }, firstWidth: 100 },
  { label: 'Story 1080×1920', size: { width: 1080, height: 1920 }, firstWidth: 150 },
  { label: 'Thanh 300×0 (lỗi dữ liệu)', size: { width: 300, height: 0 }, firstWidth: 150 },
];
const MAX_PIXELS = 4_000_000;
const DPRS = [1, 1.5, 2, 2.625, 3];

type Step = { side: 'w' | 'h'; value: number };

export default function AspectLockDemo() {
  const [preset, setPreset] = useState(0);
  const [dpr, setDpr] = useState(1.5);
  const [lock, setLock] = useState(true);
  const [steps, setSteps] = useState<Step[]>([{ side: 'w', value: 100 }]);
  const [w, setW] = useState(100);
  const [h, setH] = useState(100);
  const canvas = useRef<HTMLCanvasElement>(null);

  const intrinsic = PRESETS[preset].size;
  let overrides: SizeOverrides = {};
  const legacy = new LegacyDimensions(intrinsic.width, intrinsic.height, dpr);
  for (const s of steps) {
    overrides = s.side === 'w' ? withWidth(overrides, s.value, lock) : withHeight(overrides, s.value, lock);
    if (s.side === 'w') legacy.setWidth(s.value);
    else legacy.setHeight(s.value);
  }
  const r = resolveSize(intrinsic, overrides, dpr);

  const drawable = r.physicalWidth * r.physicalHeight <= MAX_PIXELS && r.physicalHeight > 0;
  const view = Math.min(1, 300 / Math.max(r.width, r.height));

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || !drawable) return;
    c.width = r.physicalWidth;
    c.height = r.physicalHeight;
    ctx.setTransform(r.scaleX, 0, 0, r.scaleY, 0, 0);
    ctx.fillStyle = '#1877f2';
    ctx.fillRect(0, 0, intrinsic.width, intrinsic.height || 1);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    const rad = Math.min(intrinsic.width, intrinsic.height || intrinsic.width) * 0.35;
    ctx.arc(intrinsic.width / 2, (intrinsic.height || 1) / 2, rad, 0, Math.PI * 2);
    ctx.fill();
  }, [drawable, r.physicalWidth, r.physicalHeight, r.scaleX, r.scaleY, intrinsic.width, intrinsic.height]);

  const lw = legacy.width;
  const lh = legacy.height;

  return (
    <div className='page'>
      <p className='hint'>
        Đặt chiều rộng hoặc chiều cao cho một hoạt hình có kích thước gốc. Khoá tỉ lệ bật thì đặt chiều này sẽ bỏ ghi đè chiều kia.
        So số điểm ảnh thật của bản gốc (Math.floor) với bản mới (làm tròn).
      </p>
      <div className='toolbar'>
        {PRESETS.map((p, i) => (
          <button
            key={p.label}
            className={'btn' + (i === preset ? ' active' : '')}
            onClick={() => {
              setPreset(i);
              setSteps([{ side: 'w', value: p.firstWidth }]);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <span className='muted'>dpr</span>
        {DPRS.map((d) => (
          <button key={d} className={'btn' + (d === dpr ? ' active' : '')} onClick={() => setDpr(d)}>
            {d}
          </button>
        ))}
        <label>
          <input type='checkbox' checked={lock} onChange={(e) => setLock(e.target.checked)} /> Khoá tỉ lệ
        </label>
      </div>
      <div className='toolbar'>
        <label>
          Rộng <input type='number' min={1} max={400} value={w} onChange={(e) => setW(Number(e.target.value) || 1)} style={{ width: 70 }} />
        </label>
        <button className='btn' onClick={() => setSteps((s) => [...s, { side: 'w', value: w }])}>
          Đặt rộng
        </button>
        <label>
          Cao <input type='number' min={1} max={400} value={h} onChange={(e) => setH(Number(e.target.value) || 1)} style={{ width: 70 }} />
        </label>
        <button className='btn' onClick={() => setSteps((s) => [...s, { side: 'h', value: h }])}>
          Đặt cao
        </button>
        <button className='btn' onClick={() => setSteps([])}>
          Về kích thước gốc
        </button>
      </div>
      <div className='log'>
        <div className='muted'>Các lần đặt: {steps.map((s) => (s.side === 'w' ? `rộng ${s.value}` : `cao ${s.value}`)).join(' → ') || '(chưa)'}</div>
        <div className={lw.physical === r.physicalWidth && lh.physical === r.physicalHeight ? 'ok' : 'warn'}>
          Bản gốc: logic {+lw.logical.toFixed(3)}×{+lh.logical.toFixed(3)}, thật {lw.physical}×{lh.physical}
          {lw.overridden && lh.overridden ? ', cả hai bị ghi đè (méo, không báo)' : ''}
        </div>
        <div className={r.distorted ? 'warn' : 'ok'}>
          Bản mới: logic {+r.width.toFixed(3)}×{+r.height.toFixed(3)}, thật {r.physicalWidth}×{r.physicalHeight}
          {r.distorted ? ', đã méo (distorted = true)' : ''}
        </div>
      </div>
      {drawable ? (
        <canvas ref={canvas} style={{ width: r.width * view, height: r.height * view, border: '1px solid #8884' }} />
      ) : (
        <div className='muted'>Không vẽ: bộ đệm {r.physicalWidth}×{r.physicalHeight} quá lớn hoặc cao bằng 0.</div>
      )}
      <div className='stats'>
        <Stat label='Tỉ lệ gốc' value={intrinsic.height ? (intrinsic.width / intrinsic.height).toFixed(4) : 'không có'} />
        <Stat label='Hệ số vẽ (mới)' value={`${r.scaleX.toFixed(4)} × ${r.scaleY.toFixed(4)}`} />
        <Stat label='Lệch điểm ảnh thật' value={`${r.physicalWidth - lw.physical}, ${r.physicalHeight - lh.physical}`} />
      </div>
    </div>
  );
}
