import { useEffect, useRef, useState } from 'react';
import { CONTROLS_HIDE_MS, controlsVisible, useInteractionCounter, useUserInteraction, type OnInteraction } from '../lib/interactionCounter';
import { Log, Stat, useLog } from './shared';

/** cờ "đang kéo": bật khi nhấn, tắt khi thả ở bất kỳ đâu trên trang */
function useDragging(): [boolean, () => void] {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!dragging) return;
    const stop = () => setDragging(false);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [dragging]);
  return [dragging, () => setDragging(true)];
}

function Scrubber({ onInteraction, progress, setProgress }: { onInteraction: OnInteraction; progress: number; setProgress: (p: number) => void }) {
  const [dragging, start] = useDragging();
  useUserInteraction('scrubber', dragging, onInteraction);
  return (
    <input
      type='range'
      min={0}
      max={100}
      value={progress}
      style={{ flex: 1 }}
      aria-label='Thanh tua'
      onPointerDown={start}
      onChange={(e) => setProgress(+e.target.value)}
    />
  );
}

function Volume({ onInteraction }: { onInteraction: OnInteraction }) {
  const [dragging, start] = useDragging();
  const [v, setV] = useState(70);
  useUserInteraction('volume', dragging, onInteraction);
  return (
    <input
      type='range'
      min={0}
      max={100}
      value={v}
      style={{ width: 80 }}
      aria-label='Âm lượng'
      onPointerDown={start}
      onChange={(e) => setV(+e.target.value)}
    />
  );
}

function SettingsMenu({ onInteraction }: { onInteraction: OnInteraction }) {
  const [open, setOpen] = useState(false);
  useUserInteraction('settings_menu', open, onInteraction);
  return (
    <span style={{ position: 'relative' }}>
      <button className='btn' onClick={() => setOpen((o) => !o)}>
        Cài đặt {open ? '▲' : '▼'}
      </button>
      {open && (
        <span className='card' style={{ position: 'absolute', bottom: '110%', right: 0, whiteSpace: 'nowrap', fontSize: 12 }}>
          Chất lượng: tự động
        </span>
      )}
    </span>
  );
}

export default function InteractionCounterDemo() {
  const { onInteraction, ongoingCount, names } = useInteractionCounter();
  const { lines, add } = useLog(30);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(10);
  const [hovering, setHovering] = useState(false);
  const [idle, setIdle] = useState(false);
  const [recent, setRecent] = useState(true);
  const [menuMounted, setMenuMounted] = useState(true);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const logged: OnInteraction = (e) => {
    add(`${e.name}: ${e.type === 'started' ? 'bắt đầu' : e.type === 'ended' ? 'kết thúc' : 'đang diễn ra'}`, e.type === 'ended' ? 'muted' : 'ok');
    onInteraction(e);
  };

  // con trỏ trên video và chưa đứng yên cũng là một tương tác
  useUserInteraction('pointer_active', hovering && !idle, logged);

  useEffect(() => {
    if (paused || !recent) return;
    const t = setTimeout(() => setRecent(false), CONTROLS_HIDE_MS);
    return () => clearTimeout(t);
  }, [recent, paused]);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setProgress((p) => (p >= 100 ? 0 : p + 1)), 400);
    return () => clearInterval(t);
  }, [paused]);

  const onMove = () => {
    setHovering(true);
    setIdle(false);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), 2000);
  };

  const visible = controlsVisible({ adStarting: false, ongoingInteractions: ongoingCount, recentlyShown: recent, paused, ended: false, playbackEnded: false });

  return (
    <div className='page'>
      <p className='hint'>
        Video đang chạy thì thanh điều khiển tự ẩn sau {CONTROLS_HIDE_MS / 1000} giây. Di chuột trên video, kéo thanh tua, kéo âm lượng hay mở menu đều là tương tác có tên, và còn
        ít nhất một tương tác thì thanh không ẩn. Đứng yên chuột 2 giây là hết tương tác "con trỏ". Gỡ menu khi nó đang mở để xem tên được dọn lúc unmount.
      </p>
      <div
        onPointerMove={onMove}
        onPointerLeave={() => {
          setHovering(false);
          if (idleTimer.current) clearTimeout(idleTimer.current);
        }}
        style={{ position: 'relative', height: 220, borderRadius: 8, background: 'linear-gradient(135deg,#1e3a5f,#0b1320)', overflow: 'hidden' }}
      >
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff', fontSize: 40, opacity: 0.6 }}>{paused ? '❚❚' : '▶'}</div>
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            padding: 8,
            background: 'rgba(0,0,0,.55)',
            transition: 'opacity .3s, transform .3s',
            opacity: visible ? 1 : 0,
            transform: visible ? 'none' : 'translateY(100%)',
          }}
        >
          <button className='btn' onClick={() => setPaused((p) => !p)}>
            {paused ? 'Phát' : 'Dừng'}
          </button>
          <Scrubber onInteraction={logged} progress={progress} setProgress={setProgress} />
          <Volume onInteraction={logged} />
          {menuMounted && <SettingsMenu onInteraction={logged} />}
        </div>
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => setRecent(true)}>
          Hiện lại {CONTROLS_HIDE_MS / 1000} giây
        </button>
        <button className='btn' onClick={() => setMenuMounted((m) => !m)}>
          {menuMounted ? 'Gỡ menu cài đặt' : 'Gắn lại menu cài đặt'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Tương tác đang diễn ra' value={ongoingCount} />
        <Stat label='Thanh điều khiển' value={visible ? 'hiện' : 'ẩn'} />
        <Stat label='Tên đang giữ' value={names().join(', ') || '—'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
