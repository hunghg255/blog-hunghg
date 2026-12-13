import { useState } from 'react';
import { clampView, clampViewLikeOriginal, coverage, getPartialLimits, getPartialLimitsWithThresholds, type GPanoCrop, type PartialLimits, type View } from '../lib/panoLimits';
import { Stat } from './shared';

const W = 360;
const H = 180;
const fmt = (n: number | null) => (n == null ? '—' : `${Math.round(n * 10) / 10}°`);

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className='switch' style={{ minWidth: 200 }}>
      {label} {value}
      <input type='range' min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function ViewBox({ v, color, dash }: { v: View; color: string; dash?: string }) {
  // vẽ gần đúng trên ảnh trải phẳng: ô fov×fov quanh tâm (yaw, pitch)
  const x = v.yaw + 180 - v.fov / 2;
  const y = 90 - v.pitch - v.fov / 2;
  return <rect x={x} y={y} width={v.fov} height={v.fov} fill='none' stroke={color} strokeWidth={1.5} strokeDasharray={dash} />;
}

export default function PanoLimitsDemo() {
  const [crop, setCrop] = useState<GPanoCrop>({ fullWidth: 3600, fullHeight: 1800, cropLeft: 900, cropWidth: 1800, cropTop: 450, cropHeight: 900 });
  const [view, setView] = useState<View>({ yaw: -80, pitch: 30, fov: 60 });
  const set = (k: keyof GPanoCrop) => (v: number) => setCrop((c) => ({ ...c, [k]: v }));
  const setV = (k: keyof View) => (v: number) => setView((x) => ({ ...x, [k]: v }));

  const raw = getPartialLimits(crop);
  const thr = getPartialLimitsWithThresholds(crop);
  const cov = coverage(crop);
  const orig = clampViewLikeOriginal(view, thr);
  const mine = clampView(view, raw, 1);
  const row = (name: string, l: PartialLimits) => (
    <tr>
      <td>{name}</td>
      <td>{fmt(l.left)}</td>
      <td>{fmt(l.right)}</td>
      <td>{fmt(l.top)}</td>
      <td>{fmt(l.bottom)}</td>
    </tr>
  );

  return (
    <div className='page'>
      <p className='hint'>
        Ảnh 360 chụp không trọn vòng: ảnh thật chỉ là một vùng cắt của tấm trải phẳng 3600×1800 (thẻ GPano trong JPEG). Từ vùng cắt tính ra giới hạn trái, phải, trên, dưới (độ) rồi
        kẹp hướng nhìn. Khung xanh là hướng nhìn bạn chọn, khung cam nét đứt là sau khi kẹp như bản gốc, khung xanh lá là bản viết lại. Thử đặt mép trên đúng đường xích đạo (cropTop
        900): giới hạn trên bằng 0° và bản gốc bỏ qua nó.
      </p>
      <div className='toolbar'>
        <Slider label='cropLeft' value={crop.cropLeft} min={0} max={3600 - crop.cropWidth} onChange={set('cropLeft')} />
        <Slider label='cropWidth' value={crop.cropWidth} min={100} max={3600} onChange={set('cropWidth')} />
        <Slider label='cropTop' value={crop.cropTop} min={0} max={1800 - crop.cropHeight} onChange={set('cropTop')} />
        <Slider label='cropHeight' value={crop.cropHeight} min={100} max={1800} onChange={set('cropHeight')} />
      </div>
      <div className='toolbar'>
        <Slider label='yaw' value={view.yaw} min={-180} max={180} onChange={setV('yaw')} />
        <Slider label='pitch' value={view.pitch} min={-90} max={90} onChange={setV('pitch')} />
        <Slider label='fov' value={view.fov} min={20} max={120} onChange={setV('fov')} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 720, background: 'rgba(128,128,128,.12)', borderRadius: 6 }}>
        <rect x={cov.yawMin + 180} y={90 - cov.pitchMax} width={cov.yawMax - cov.yawMin} height={cov.pitchMax - cov.pitchMin} fill='rgba(66,133,244,.25)' />
        <line x1={0} x2={W} y1={90} y2={90} stroke='currentColor' strokeOpacity={0.2} />
        <line y1={0} y2={H} x1={180} x2={180} stroke='currentColor' strokeOpacity={0.2} />
        <ViewBox v={view} color='#4285f4' />
        <ViewBox v={orig} color='#f29900' dash='4 3' />
        <ViewBox v={mine} color='#34a853' />
      </svg>
      <div className='stats'>
        <Stat label='Phủ ngang' value={`${Math.round(cov.yawMax - cov.yawMin)}°`} />
        <Stat label='Bản gốc kẹp' value={`${Math.round(orig.yaw)}°, ${Math.round(orig.pitch)}°`} />
        <Stat label='Bản viết lại kẹp' value={`${Math.round(mine.yaw)}°, ${Math.round(mine.pitch)}°`} />
      </div>
      <table className='card' style={{ width: '100%', textAlign: 'right' }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>Giới hạn</th>
            <th>trái</th>
            <th>phải</th>
            <th>trên</th>
            <th>dưới</th>
          </tr>
        </thead>
        <tbody>
          {row('Tính thẳng từ vùng cắt', raw)}
          {row('Có ngưỡng (350°, 87,5°)', thr)}
        </tbody>
      </table>
    </div>
  );
}
