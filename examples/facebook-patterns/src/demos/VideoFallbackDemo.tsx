import { useRef, useState } from 'react';
import { FakePlayer, VideoFallback } from '../lib/videoFallback';
import { Log, Stat, useLog } from './shared';

type Mode = 'plain' | 'defer' | 'legacy';
const MODES: { id: Mode; label: string }[] = [
  { id: 'plain', label: 'Không hoãn' },
  { id: 'defer', label: 'Hoãn khi tab ẩn' },
  { id: 'legacy', label: 'Hoãn, cờ đầu như bản gốc' },
];

export default function VideoFallbackDemo() {
  const { lines, add, clear } = useLog(40);
  const [mode, setMode] = useState<Mode>('defer');
  const [, force] = useState(0);
  const timer = useRef<(() => void) | null>(null);
  const make = (m: Mode) => {
    const p = new FakePlayer();
    const f = new VideoFallback({
      timeoutMs: 8000,
      deferWhenInactive: m !== 'plain',
      active: true,
      legacyInitialInactive: m === 'legacy',
      setTimer: (fn) => (timer.current = fn),
      clearTimer: () => (timer.current = null),
    });
    f.enable(p);
    return { p, f, seen: 0 };
  };
  const sys = useRef(make('defer'));
  const flush = () => {
    const { p } = sys.current;
    for (const e of p.events.slice(sys.current.seen)) add(e, e.startsWith('entered') ? 'err' : e.includes('deferred') ? 'warn' : 'muted');
    sys.current.seen = p.events.length;
    force((n) => n + 1);
  };
  const reset = (m: Mode) => {
    setMode(m);
    sys.current = make(m);
    clear();
    add(`trình phát mới (${MODES.find((x) => x.id === m)!.label}), timeout 8 giây`, 'muted');
    force((n) => n + 1);
  };
  const { p, f } = sys.current;
  return (
    <div className='page'>
      <p className='hint'>
        Ẩn tab rồi để hết 8 giây tải: chế độ hoãn không bật giao diện dự phòng mà chờ, mở lại tab thì phát lại một lần. Chế độ "cờ đầu như
        bản gốc" coi tab là ẩn ngay từ đầu, nên hết giờ ở tab đang mở cũng không vào dự phòng.
      </p>
      <div className='toolbar'>
        {MODES.map((m) => (
          <button key={m.id} className={'btn' + (m.id === mode ? ' active' : '')} onClick={() => reset(m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => (f.setActive(false), add('tab bị ẩn', 'muted'), flush())}>Ẩn tab</button>
        <button className='btn' onClick={() => (f.setActive(true), add('quay lại tab', 'muted'), flush())}>Mở lại tab</button>
        <button
          className='btn primary'
          onClick={() => {
            const fn = timer.current;
            add(fn ? 'hết 8 giây' : 'không có hẹn giờ đang chờ', 'muted');
            fn?.();
            timer.current = null;
            flush();
          }}
        >
          Hết giờ tải
        </button>
        <button className='btn' onClick={() => (f.onError(), flush())}>Lỗi phát</button>
        <button className='btn' onClick={() => ((p.state = 'playing'), add('bắt đầu phát', 'ok'), flush())}>Phát được</button>
      </div>
      <div className='stats'>
        <Stat label='Trạng thái trình phát' value={p.state} />
        <Stat label='Tab hoạt động' value={f.active ? 'có' : 'không'} />
        <Stat label='Chờ thử lại' value={f.pendingRetry ? 'có' : 'không'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
