import { useEffect, useRef, useState } from 'react';
import { GuidePlayer, wrapYaw, type Interval, type Keyframe, type View } from '../lib/sphericalGuide';
import { Stat } from './shared';
import './SphericalGuideDemo.css';

const DURATION = 24_000;
const KEYFRAMES: Keyframe[] = [
  [0, 0, 0],
  [6000, 10, 90],
  [7000, 0, 150],
  [14000, -15, -150],
  [21000, 20, -60],
];
const LANDMARKS = [
  { yaw: 0, label: 'Sân khấu' },
  { yaw: 90, label: 'Ban nhạc' },
  { yaw: 150, label: 'Khán giả' },
  { yaw: -150, label: 'Cổng vào' },
  { yaw: -60, label: 'Màn hình lớn' },
  { yaw: -105, label: 'Quầy nước' },
];
const PX_PER_DEG_X = 4;
const PX_PER_DEG_Y = 2;
const STRIP = 360 * PX_PER_DEG_X;
const VIEW_W = 360;
const VIEW_H = 180;

export default function SphericalGuideDemo() {
  const timeRef = useRef(0);
  const playingRef = useRef(false);
  const viewRef = useRef<View>({ pitch: 0, yaw: 0 });
  const guideRef = useRef<GuidePlayer | null>(null);
  const dragRef = useRef<{ x: number; y: number; view: View } | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState<View>({ pitch: 0, yaw: 0 });
  const [enabled, setEnabled] = useState(true);
  const [smooth, setSmooth] = useState(true);
  const [iv, setIv] = useState<Interval | null>(null);
  const [intervals, setIntervals] = useState(0);

  // Tạo bộ điều khiển một lần cho mỗi lựa chọn "mượt".
  useEffect(() => {
    const guide = new GuidePlayer(KEYFRAMES, { pitch: 0, yaw: 0 }, {
      currentTime: () => timeRef.current / 1000,
      isPlaying: () => playingRef.current,
      getView: () => viewRef.current,
      setView: (v) => {
        viewRef.current = v;
        setView(v);
      },
    }, { smoothShortGaps: smooth });
    const offToggle = guide.on('toggle', (on) => setEnabled(on));
    const offIv = guide.on('interval', (next) => {
      setIv(next);
      setIntervals((n) => n + 1);
    });
    guide.setEnabled(true);
    guide.tick(true);
    setIv(guide.interval);
    guideRef.current = guide;
    return () => {
      offToggle();
      offIv();
      guide.setEnabled(false);
      guideRef.current = null;
    };
  }, [smooth]);

  // Đồng hồ giả của "video".
  useEffect(() => {
    if (!playing) return;
    playingRef.current = true;
    guideRef.current?.resume();
    let last = performance.now();
    let frame = 0;
    const step = (now: number) => {
      timeRef.current = Math.min(DURATION, timeRef.current + (now - last));
      last = now;
      setTime(timeRef.current);
      if (timeRef.current >= DURATION) {
        playingRef.current = false;
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      playingRef.current = false;
      cancelAnimationFrame(frame);
    };
  }, [playing]);

  const seek = (ms: number) => {
    timeRef.current = ms;
    setTime(ms);
    guideRef.current?.tick(true);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, view: viewRef.current };
    guideRef.current?.setEnabled(false, 'user');
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const v = {
      yaw: wrapYaw(d.view.yaw - (e.clientX - d.x) / PX_PER_DEG_X),
      pitch: Math.max(-45, Math.min(45, d.view.pitch + (e.clientY - d.y) / PX_PER_DEG_Y)),
    };
    viewRef.current = v;
    setView(v);
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  const offsetX = ((((view.yaw + 180) * PX_PER_DEG_X - VIEW_W / 2) % STRIP) + STRIP) % STRIP;
  const offsetY = (90 - view.pitch) * PX_PER_DEG_Y - VIEW_H / 2;

  return (
    <div className='page sgd-demo'>
      <h1>Đường dẫn hướng cho video 360 độ</h1>
      <p className='hint'>
        Bấm Phát. Góc nhìn đứng yên ở mốc cũ rồi xoay trong 2 giây cuối trước mốc mới. Kéo khung hình để tự nhìn quanh (hướng dẫn tắt), rồi bấm "Bật
        lại hướng dẫn": góc nhìn quay về đường dẫn trong khoảng 2 giây. Mốc 6 s và 7 s chỉ cách nhau 1 giây, tắt "chống nhảy" để thấy góc nhìn giật
        ở giây thứ 6.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => setPlaying((p) => !p)}>
          {playing ? 'Tạm dừng' : 'Phát'}
        </button>
        <button className='btn' onClick={() => guideRef.current?.setEnabledOnResume(true, 'user')} disabled={enabled}>
          Bật lại hướng dẫn
        </button>
        <label className='switch'>
          <input type='checkbox' checked={smooth} onChange={(e) => setSmooth(e.target.checked)} /> chống nhảy khi hai mốc gần nhau
        </label>
      </div>
      <div
        className={`sgd-view${enabled ? '' : ' sgd-free'}`}
        style={{ width: VIEW_W, height: VIEW_H }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role='img'
        aria-label={`Góc nhìn yaw ${Math.round(view.yaw)} độ, pitch ${Math.round(view.pitch)} độ`}
      >
        <div className='sgd-strip' style={{ transform: `translate(${-offsetX}px, ${-offsetY}px)` }}>
          {[0, STRIP].map((base) =>
            LANDMARKS.map((l) => (
              <span key={`${base}-${l.label}`} className='sgd-mark' style={{ left: base + (l.yaw + 180) * PX_PER_DEG_X, top: 90 * PX_PER_DEG_Y }}>
                {l.label}
              </span>
            )),
          )}
        </div>
        <span className='sgd-badge'>{enabled ? 'đang theo hướng dẫn' : 'tự nhìn'}</span>
      </div>
      <label className='sgd-seek'>
        <span>{(time / 1000).toFixed(1)} s</span>
        <input type='range' min={0} max={DURATION} step={100} value={time} onChange={(e) => seek(Number(e.target.value))} />
        <span className='sgd-ticks' aria-hidden>
          {KEYFRAMES.map((k) => (
            <i key={k[0]} style={{ left: `${(k[0] / DURATION) * 100}%` }} />
          ))}
        </span>
      </label>
      <div className='stats'>
        <Stat label='yaw' value={`${Math.round(view.yaw)}°`} />
        <Stat label='pitch' value={`${Math.round(view.pitch)}°`} />
        <Stat label='đoạn đang chạy' value={iv ? `${fmt(iv.baseTime)} → ${fmt(iv.nextTime)}` : '…'} />
        <Stat label='số lần tính đoạn mới' value={intervals} />
      </div>
    </div>
  );
}

function fmt(ms: number) {
  return ms === Infinity ? '∞' : `${(ms / 1000).toFixed(1)} s`;
}
