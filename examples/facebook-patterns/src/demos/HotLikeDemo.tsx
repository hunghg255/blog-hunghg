import { useEffect, useMemo, useRef, useState } from 'react';
import { getAudioContext } from '../lib/audioArbiter';
import {
  SIZE_PX,
  SIZE_TIMES,
  SNAP_KEYFRAMES,
  createHoldController,
  createHotLikeSounds,
  outcomeForHold,
  previewSize,
  shakeAngle,
  type HotLikeSize,
} from '../lib/hotLike';
import { Log, Stat, useLog } from './shared';
import './HotLikeDemo.css';

interface Bubble {
  id: number;
  kind: 'like';
  size: HotLikeSize;
  ms: number;
}

let nextId = 1;

function ThumbIcon({ size }: { size: number }) {
  return (
    <svg viewBox='0 0 36 36' width={size} height={size} aria-hidden='true'>
      <path
        fill='currentColor'
        d='M10 30H7.8C6.6 30 6 27.8 6 23.4s.6-6.7 1.8-6.7H10c.6 0 1 .5 1 1V29c0 .6-.4 1-1 1Zm7-24c0-.6.4-1 1-1 1.2 0 4 .8 4 5.6 0 1.6-.2 2.5-.3 3.1 0 .2.2.4.4.4 4.8 0 7.4 1.3 7.4 2.6 0 .6-.3 1.2-.7 1.6.7.4 1.2 1.2 1.2 2 0 1-.6 1.8-1.4 2.2.2.4.4.8.4 1.3 0 1.1-.6 2-1.6 2.2.1.2.1.5.1.8 0 1.1-1.9 2.1-6.5 2.1-3.3 0-5.6-.6-6.5-1-.6-.3-1.5-.9-1.5-2.6v-6.6c0-3.8 4.3-5 4.3-8.7 0-2.3-.3-3.3-.3-4.1Z'
      />
    </svg>
  );
}

export default function HotLikeDemo() {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [holdMs, setHoldMs] = useState(0);
  const [holding, setHolding] = useState(false);
  const [popped, setPopped] = useState(false);
  const [sound, setSound] = useState(false);
  const [mode, setMode] = useState<'fixed' | 'original'>('fixed');
  const [jank, setJank] = useState(false);
  const { lines, add } = useLog(14);
  const raf = useRef(0);
  const sinceRef = useRef(0);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const sounds = useMemo(() => createHotLikeSounds(() => (soundRef.current ? getAudioContext() : null)), []);
  const previewRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const send = (size: HotLikeSize, ms: number) => {
    setBubbles((b) => [...b.slice(-7), { id: nextId++, kind: 'like', size, ms }]);
  };

  const ctrl = useMemo(
    () =>
      createHoldController({
        lateRelease: () => (modeRef.current === 'original' ? 'legacy' : 'pop'),
        onStart(since) {
          sinceRef.current = since;
          setHolding(true);
          setPopped(false);
          sounds.start();
          const loop = () => {
            setHoldMs(Date.now() - sinceRef.current);
            raf.current = requestAnimationFrame(loop);
          };
          raf.current = requestAnimationFrame(loop);
        },
        onRelease(size, ms) {
          if (ms >= SIZE_TIMES.large) add(`Hẹn giờ nổ chạy trễ, thả sau ${ms}ms: bản gốc gửi "small"`, 'err');
          cancelAnimationFrame(raf.current);
          setHolding(false);
          const finalSize = size;
          sounds.snap(finalSize);
          previewRef.current?.animate(SNAP_KEYFRAMES, { duration: 300, easing: 'ease-out' });
          add(`Thả sau ${ms}ms → gửi sticker ${finalSize} (${SIZE_PX[finalSize]}px)`, 'ok');
          setTimeout(() => send(finalSize, ms), 300);
          setTimeout(() => setHoldMs(0), 320);
        },
        onPop(reason, ms) {
          cancelAnimationFrame(raf.current);
          setHolding(false);
          setPopped(true);
          sounds.pop();
          add(
            reason === 'timeout' ? `Giữ ${ms}ms (≥ ${SIZE_TIMES.large}ms) → nổ, không gửi` : reason === 'leave' ? `Kéo chuột ra ngoài nút sau ${ms}ms → huỷ` : `Hệ thống huỷ thao tác (pointercancel) → huỷ`,
            'warn',
          );
          setTimeout(() => {
            setHoldMs(0);
            setPopped(false);
          }, 250);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => () => {
    ctrl.dispose();
    cancelAnimationFrame(raf.current);
    sounds.stop();
  }, [ctrl, sounds]);

  // Giả lập tab bận: chặn luồng chính 1.2s ngay sau khi bấm, hẹn giờ 3s chạy trễ.
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    ctrl.down();
    if (jank) {
      setTimeout(() => {
        const end = performance.now() + 1200;
        while (performance.now() < end) {
          /* bận */
        }
      }, 2600);
    }
  };

  const size = previewSize(holdMs);
  const angle = holding ? shakeAngle(holdMs) : 0;
  const outcome = holdMs ? outcomeForHold(holdMs) : null;

  return (
    <div className='page hl-demo'>
      <h1>Hot Like: nhấn giữ để Like to hơn</h1>
      <p className='hint'>
        Nhấn giữ nút Like. Dưới 1s là sticker nhỏ, dưới 2s vừa, dưới 3s lớn; giữ đủ 3s thì bóng nổ và không gửi gì. Kéo chuột ra khỏi nút trong lúc giữ cũng huỷ. Bấm phím Enter khi nút đang được focus thì gửi ngay sticker nhỏ.
      </p>
      <div className='toolbar'>
        <label>
          <input type='checkbox' checked={sound} onChange={(e) => setSound(e.target.checked)} /> Âm thanh (Web Audio)
        </label>
        <label>
          <input type='checkbox' checked={jank} onChange={(e) => setJank(e.target.checked)} /> Tab bận 1.2s ở giây thứ 2.6
        </label>
        <label>
          Khi thả sau 3s{' '}
          <select value={mode} onChange={(e) => setMode(e.target.value as 'fixed' | 'original')}>
            <option value='fixed'>Bản sửa: coi là nổ</option>
            <option value='original'>Như bản gốc: getStickerIDForTime trả "small"</option>
          </select>
        </label>
      </div>
      <div className='hl-chat'>
        <div className='hl-thread'>
          {bubbles.length === 0 && <div className='muted'>Chưa có lượt thích nào.</div>}
          {bubbles.map((b) => (
            <div key={b.id} className='hl-sent' style={{ color: 'var(--hl-blue)' }} title={`${b.ms}ms`}>
              <ThumbIcon size={SIZE_PX[b.size]} />
            </div>
          ))}
          {(holding || holdMs > 0) && (
            <div className={`hl-preview${popped ? ' popped' : ''}`} ref={previewRef} style={{ width: size, height: size, transform: `rotate(${angle}deg)` }}>
              <ThumbIcon size={Math.max(size, 1)} />
            </div>
          )}
        </div>
        <div className='hl-composer'>
          <div className='hl-input'>Aa</div>
          <button
            className='hl-like'
            aria-label='Gửi lượt thích'
            onPointerDown={onDown}
            onPointerUp={() => ctrl.up()}
            onPointerLeave={() => ctrl.leave()}
            onPointerCancel={() => ctrl.cancel()}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                ctrl.keyboard();
              }
            }}
          >
            <ThumbIcon size={28} />
          </button>
        </div>
      </div>
      <div className='hl-meter' aria-hidden='true'>
        <div className='hl-meter-fill' style={{ width: `${Math.min(100, (holdMs / SIZE_TIMES.large) * 100)}%` }} />
        <span style={{ left: '33.3%' }}>1s</span>
        <span style={{ left: '66.6%' }}>2s</span>
        <span style={{ left: '100%' }}>3s</span>
      </div>
      <div className='stats'>
        <Stat label='Đã giữ' value={`${holdMs}ms`} />
        <Stat label='Nếu thả bây giờ' value={outcome == null ? '–' : outcome === 'pop' ? 'nổ' : `${outcome} (${SIZE_PX[outcome]}px)`} />
        <Stat label='Rung' value={holding ? `±${Math.abs(angle)}°` : '–'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
