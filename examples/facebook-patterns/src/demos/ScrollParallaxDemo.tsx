import { useCallback, useEffect, useRef, useState } from 'react';
import { legacyParallaxYaw, parallaxYaw } from '../lib/scrollParallax';
import { Stat } from './shared';

const PX_PER_DEG = 4;
const FRAME_W = 280;
const HALF_FOV = FRAME_W / PX_PER_DEG / 2; // 35 độ
const ANCHOR = 50;

function Panorama({ yaw, extent }: { yaw: number; extent: number }) {
  // dải ảnh từ -180 tới 180 độ; phần ngoài extent tô tối
  const marks = [];
  for (let d = -180; d <= 180; d += 30) marks.push(d);
  const offset = FRAME_W / 2 - (yaw + 180) * PX_PER_DEG;
  return (
    <div style={{ width: FRAME_W, height: 150, overflow: 'hidden', position: 'relative', borderRadius: 12, margin: '0 auto' }}>
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: offset,
          width: 360 * PX_PER_DEG,
          height: 150,
          background: 'linear-gradient(90deg,#2b4c7e,#3f8f6b,#c9a227,#b5523b,#6a3f8f,#2b4c7e)',
        }}
      >
        {marks.map((d) => (
          <span key={d} style={{ position: 'absolute', left: (d + 180) * PX_PER_DEG - 12, top: 64, fontSize: 12, color: '#fff' }}>
            {d}°
          </span>
        ))}
        {extent < 360 ? (
          <>
            <div style={{ position: 'absolute', left: 0, width: (180 - extent / 2) * PX_PER_DEG, top: 0, bottom: 0, background: 'rgba(0,0,0,.75)' }} />
            <div style={{ position: 'absolute', right: 0, width: (180 - extent / 2) * PX_PER_DEG, top: 0, bottom: 0, background: 'rgba(0,0,0,.75)' }} />
          </>
        ) : null}
      </div>
      <div style={{ position: 'absolute', left: FRAME_W / 2 - 1, top: 0, bottom: 0, width: 2, background: 'rgba(255,255,255,.6)' }} />
    </div>
  );
}

export default function ScrollParallaxDemo() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [extent, setExtent] = useState(360);
  const [baseYaw, setBaseYaw] = useState(0);
  const [legacy, setLegacy] = useState(false);
  const [position, setPosition] = useState(-150);

  const measure = useCallback(() => {
    const box = scrollRef.current;
    const frame = frameRef.current;
    if (!box || !frame) return;
    const b = box.getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    const center = f.top + f.height / 2 - b.top;
    // khung ở mép dưới vùng nhìn = -100, ở mép trên = 200
    setPosition(Math.round(200 - (center / b.height) * 300));
  }, []);

  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    box.scrollTop = 0;
    measure();
    box.addEventListener('scroll', measure, { passive: true });
    return () => box.removeEventListener('scroll', measure);
  }, [measure]);

  const limit = extent < 360 ? extent / 2 : 0;
  const result = legacy
    ? legacyParallaxYaw(position, ANCHOR, baseYaw, limit, limit, HALF_FOV)
    : { ...parallaxYaw(position, { anchor: ANCHOR, baseYaw, extent, halfFov: HALF_FOV }), success: true };

  return (
    <div className='page'>
      <p className='hint'>
        Cuộn khung bên dưới: khi khung video trôi từ dưới lên, góc nhìn lia từ trái sang phải. Vạch trắng là giữa khung
        nhìn; vùng tối là phần ảnh không có (ảnh toàn cảnh không đủ 360 độ).
      </p>
      <div className='toolbar'>
        <button className={'btn' + (extent === 360 ? ' active' : '')} onClick={() => setExtent(360)}>
          Ảnh 360 đầy đủ
        </button>
        <button className={'btn' + (extent === 180 ? ' active' : '')} onClick={() => setExtent(180)}>
          Toàn cảnh 180°
        </button>
        <button className={'btn' + (extent === 100 ? ' active' : '')} onClick={() => setExtent(100)}>
          Toàn cảnh hẹp 100°
        </button>
        <button className={'btn' + (baseYaw === 0 ? ' active' : '')} onClick={() => setBaseYaw(0)}>
          Góc ban đầu 0°
        </button>
        <button className={'btn' + (baseYaw === 90 ? ' active' : '')} onClick={() => setBaseYaw(90)}>
          Góc ban đầu 90°
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div ref={scrollRef} className='card' style={{ height: 300, overflowY: 'auto' }}>
        <div style={{ height: 320 }} className='muted'>
          Cuộn xuống…
        </div>
        <div ref={frameRef}>
          <Panorama yaw={result.yaw} extent={extent} />
        </div>
        <div style={{ height: 320 }} />
      </div>
      <div className='stats'>
        <Stat label='Vị trí' value={position} />
        <Stat label='Góc nhìn (yaw)' value={`${result.yaw.toFixed(1)}°`} />
        <Stat label='Lia trái / phải' value={`${result.left.toFixed(1)}° / ${result.right.toFixed(1)}°`} />
        <Stat label='Kết quả hợp lệ' value={result.success ? 'có' : 'không, về 0°'} />
      </div>
    </div>
  );
}
