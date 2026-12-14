import { useEffect, useRef, useState } from 'react';
import { LoopController, type LoopEnv } from '../lib/videoLoop';
import { Log, Stat, useLog } from './shared';

const CLIP_MS = 1200;

export default function VideoLoopDemo() {
  const { lines, add, clear } = useLog(30);
  const [legacy, setLegacy] = useState(false);
  const [max, setMax] = useState<number | null>(3);
  const [visible, setVisible] = useState(true);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [, force] = useState(0);
  const env = useRef<LoopEnv>({ visibleForAutoplay: true });
  const ctl = useRef<LoopController | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPlaying(false);
  };

  const play = (reason: string) => {
    stop();
    setPlaying(true);
    setProgress(0);
    add(`Phát (${reason}), lần thứ ${ctl.current?.getPlayCount() ?? 1}`, 'muted');
    const start = Date.now();
    timer.current = setInterval(() => {
      const p = Math.min(1, (Date.now() - start) / CLIP_MS);
      setProgress(p);
      if (p >= 1) {
        stop();
        const c = ctl.current;
        if (!c) return;
        const reasonBlocked = c.blockReason();
        const again = c.onFinish();
        if (!again) add(`Hết video, không phát lại (${reasonBlocked})`, reasonBlocked === 'max-reached' ? 'ok' : 'warn');
        force((n) => n + 1);
      }
    }, 50);
  };

  const build = (l: boolean, m: number | null) => {
    stop();
    ctl.current = new LoopController({ play: (r) => play(r), env: () => env.current, maxPlays: m, legacy: l });
    setProgress(0);
    clear();
    force((n) => n + 1);
  };

  useEffect(() => {
    build(legacy, max);
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legacy, max]);

  const c = ctl.current;
  return (
    <div className='page'>
      <p className='hint'>
        Một clip ngắn {CLIP_MS / 1000} giây trong feed tự phát lại khi hết, tối đa N lần phát (tính cả lần đầu). Cờ "đang lặp" là thứ giao diện đọc để hiện biểu
        tượng lặp.
      </p>
      <div style={{ height: 8, background: 'var(--border, #333)', borderRadius: 4, overflow: 'hidden', margin: '8px 0' }}>
        <div style={{ width: `${progress * 100}%`, height: '100%', background: '#1877f2' }} />
      </div>
      <div className='toolbar'>
        <button
          className='btn'
          onClick={() => {
            c?.reset();
            play('người dùng bấm');
          }}
        >
          Phát từ đầu
        </button>
        <button
          className='btn'
          onClick={() => {
            c?.setLooping(false);
            add('Giao diện đặt cờ đang lặp = false', 'muted');
            force((n) => n + 1);
          }}
        >
          Tắt lặp
        </button>
        <button
          className={'btn' + (!visible ? ' active' : '')}
          onClick={() => {
            env.current = { ...env.current, visibleForAutoplay: !visible };
            setVisible(!visible);
          }}
        >
          {visible ? 'Cuộn video ra khỏi màn hình' : 'Video đang ngoài màn hình'}
        </button>
      </div>
      <div className='toolbar'>
        {[0, 1, 2, 3, null].map((m) => (
          <button key={String(m)} className={'btn' + (max === m ? ' active' : '')} onClick={() => setMax(m)}>
            {m == null ? 'Không giới hạn' : `Tối đa ${m} lần`}
          </button>
        ))}
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Lần phát' value={c?.getPlayCount() ?? 0} />
        <Stat label='Cờ đang lặp' value={String(c?.isLooping() ?? false)} />
        <Stat label='Đang phát' value={playing ? 'có' : 'không'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
