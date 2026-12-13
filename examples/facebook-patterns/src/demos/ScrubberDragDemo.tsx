import { useEffect, useReducer, useRef, useState } from 'react';
import { createRectCache, displayRatio, dragReducer, formatTime, initialDrag, keyToTime, pointerRatio, sliderAria } from '../lib/scrubber';
import { Log, Stat, useLog } from './shared';

const DURATION = 120;
const SEEK_DELAY = 600;

/**
 * "Video" giả: thời gian chạy theo đồng hồ, seek mất SEEK_DELAY ms mới có hiệu lực.
 * Trong lúc kéo và lúc chờ seek, thời gian đứng yên (như trình phát tạm dừng khi tua).
 */
function useFakeVideo() {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const frozen = useRef(false);
  const seekTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      if (!frozen.current) setTime((t) => Math.min(DURATION, t + 0.25));
    }, 250);
    return () => window.clearInterval(id);
  }, [playing]);
  const freeze = () => {
    frozen.current = true;
  };
  const seek = (t: number) => {
    frozen.current = true;
    window.clearTimeout(seekTimer.current);
    seekTimer.current = window.setTimeout(() => {
      setTime(t);
      frozen.current = false;
    }, SEEK_DELAY);
  };
  return { time, playing, setPlaying, seek, freeze };
}

export default function ScrubberDragDemo() {
  const video = useFakeVideo();
  const [drag, dispatch] = useReducer(dragReducer, initialDrag);
  const [hold, setHold] = useState(true);
  const [timeAtRelease, setTimeAtRelease] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const renders = useRef(0);
  const [cache] = useState(() => createRectCache(() => bar.current!.getBoundingClientRect()));
  const log = useLog(6);
  renders.current++;

  // phát callback từ "hiệu ứng cuối", đúng một lần cho mỗi phiên bản trạng thái
  useEffect(() => {
    if (drag.lastEffect === 'end' && drag.ratio !== null) {
      const t = Math.min(DURATION - 0.01, drag.ratio * DURATION);
      log.add(`Thả ở ${formatTime(t)}, gửi lệnh seek (mất ${SEEK_DELAY} ms)`);
      setTimeAtRelease(video.time);
      video.seek(t);
    } else if (drag.lastEffect === 'cancel') {
      log.add('Kéo bị hủy, giữ nguyên chỗ cũ', 'warn');
      video.seek(video.time);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag.version]);

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const ro = new ResizeObserver(() => cache.invalidate());
    ro.observe(el);
    return () => ro.disconnect();
  }, [cache]);

  const ratioAt = (x: number) => pointerRatio(x, cache.get());
  const shown = displayRatio({ drag, currentTime: video.time, duration: DURATION, timeAtRelease: hold ? timeAtRelease : null });

  return (
    <div className='page'>
      <p className='hint'>
        Kéo thanh tua rồi thả. Video giả mất {SEEK_DELAY} ms mới nhảy tới chỗ mới. Tắt "giữ vị trí kéo" để thấy thanh giật về chỗ cũ trong lúc chờ. Bấm vào thanh rồi
        dùng ← → Home End.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => video.setPlaying(!video.playing)}>
          {video.playing ? 'Tạm dừng' : 'Phát'}
        </button>
        <label className='switch'>
          <input type='checkbox' checked={hold} onChange={(e) => setHold(e.target.checked)} /> giữ vị trí kéo khi chờ seek
        </label>
      </div>
      <div
        ref={bar}
        tabIndex={0}
        {...sliderAria(video.time, DURATION)}
        aria-label='Thanh tua'
        className='card'
        style={{ position: 'relative', height: 18, padding: 0, cursor: 'pointer', touchAction: 'none' }}
        onPointerEnter={() => cache.invalidate()}
        onPointerDown={(e) => {
          cache.invalidate();
          e.currentTarget.setPointerCapture(e.pointerId);
          video.freeze();
          dispatch({ type: 'down', ratio: ratioAt(e.clientX) });
        }}
        onPointerMove={(e) => {
          const r = ratioAt(e.clientX);
          setHover(r);
          dispatch({ type: 'move', ratio: Math.round(r * 1000) / 1000 });
        }}
        onPointerUp={(e) => dispatch({ type: 'up', ratio: ratioAt(e.clientX) })}
        onPointerCancel={() => dispatch({ type: 'cancel' })}
        onLostPointerCapture={() => dispatch({ type: 'cancel' })}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          const t = keyToTime(e.key, { currentTime: video.time, duration: DURATION });
          if (t === null) return;
          e.preventDefault();
          log.add(`Phím ${e.key} → ${formatTime(t)}`);
          setTimeAtRelease(null);
          video.seek(t);
        }}
      >
        <div className='badge ok' style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${shown * 100}%`, borderRadius: 4, padding: 0 }} />
        {hover !== null && (
          <span className='badge' style={{ position: 'absolute', left: `${hover * 100}%`, top: -26, transform: 'translateX(-50%)' }}>
            {formatTime(hover * DURATION)}
          </span>
        )}
      </div>
      <div className='stats'>
        <Stat label='Thời gian video' value={`${formatTime(video.time)} / ${formatTime(DURATION)}`} />
        <Stat label='Đang kéo' value={drag.dragging ? 'có' : 'không'} />
        <Stat label='Số lần render' value={renders.current} />
        <Stat label='Lần đo thanh' value={cache.measures} />
      </div>
      <Log lines={log.lines} />
    </div>
  );
}
