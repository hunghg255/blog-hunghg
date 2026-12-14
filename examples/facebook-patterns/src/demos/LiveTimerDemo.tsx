import { useEffect, useMemo, useRef, useState } from 'react';
import { LiveTimer, type TimerLabel } from '../lib/liveTimer';
import { Log, Stat, useLog } from './shared';

interface Row extends TimerLabel {
  name: string;
  text: string;
  aria: string;
  alive: boolean;
}

/** Đồng hồ ảo: hẹn giờ chỉ chạy khi bấm tua. */
function useVirtualClock(start: number) {
  const now = useRef(start);
  const timers = useRef<{ id: number; due: number; fn: () => void }[]>([]);
  const nextId = useRef(1);
  return useMemo(
    () => ({
      now: () => now.current,
      setTimer: (fn: () => void, ms: number) => {
        const id = nextId.current++;
        timers.current.push({ id, due: now.current + ms, fn });
        return id;
      },
      clearTimer: (id: unknown) => {
        timers.current = timers.current.filter((t) => t.id !== id);
      },
      advance(ms: number) {
        const end = now.current + ms;
        for (;;) {
          timers.current.sort((a, b) => a.due - b.due);
          const t = timers.current[0];
          if (!t || t.due > end) break;
          timers.current.shift();
          now.current = t.due;
          t.fn();
        }
        now.current = end;
      },
      pending: () => timers.current.length,
    }),
    [],
  );
}

const START = Date.UTC(2026, 11, 17, 6, 0, 0);

export default function LiveTimerDemo() {
  const clock = useVirtualClock(START);
  const [fast, setFast] = useState(false);
  const [, force] = useState(0);
  const [loops, setLoops] = useState(0);
  const [lastDelay, setLastDelay] = useState<number | null>(null);
  const { lines, add, clear } = useLog(30);
  const rows = useRef<Row[]>([]);

  const timer = useMemo(
    () =>
      new LiveTimer({
        now: clock.now,
        setTimer: clock.setTimer,
        clearTimer: clock.clearTimer,
        minDelayMs: fast ? 20_000 : 60_000,
        onLoop: ({ checked, written, nextDelayMs }) => {
          setLoops((n) => n + 1);
          setLastDelay(nextDelayMs);
          add(
            `vòng lặp: ${checked} nhãn, ghi ${written}, ${nextDelayMs == null ? 'dừng hẳn (mọi nhãn đều -1)' : `hẹn ${nextDelayMs / 1000}s`}`,
            nextDelayMs == null ? 'warn' : written ? 'ok' : 'muted',
          );
        },
      }),
    [clock, fast, add],
  );

  function makeRow(name: string, ageSec: number, opts: { short?: boolean; minimal?: boolean } = {}): Row {
    const row: Row = {
      name,
      utime: Math.floor(clock.now() / 1000) - ageSec,
      ...opts,
      text: '(chữ server in sẵn)',
      aria: '',
      alive: true,
      getText: () => row.text,
      setText: (t) => {
        row.text = t;
      },
      setLabel: (t) => {
        row.aria = t;
      },
      isAlive: () => row.alive,
    };
    return row;
  }

  function reset() {
    timer.stop();
    clear();
    setLoops(0);
    rows.current = [
      makeRow('Bình luận vừa đăng', 5),
      makeRow('Bản ngắn', 5, { short: true }),
      makeRow('Tin nhắn', 50 * 60),
      makeRow('Bài viết', 10 * 3600 + 50 * 60),
      makeRow('Ảnh hôm qua', 30 * 3600),
    ];
    timer.add(...rows.current);
    clock.advance(0);
    force((n) => n + 1);
  }

  useEffect(() => {
    reset();
    return () => timer.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer]);

  function tua(ms: number) {
    clock.advance(ms);
    force((n) => n + 1);
  }

  const elapsed = Math.round((clock.now() - START) / 1000);

  return (
    <div className='page'>
      <p className='hint'>
        Đồng hồ ở đây là đồng hồ ảo, chỉ chạy khi bấm tua. Mỗi nhãn tự báo bao lâu nữa nó đổi chữ; bộ hẹn giờ lấy số nhỏ nhất nhưng không bao giờ dưới 60 giây.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => tua(20_000)}>
          Tua 20 giây
        </button>
        <button className='btn' onClick={() => tua(60_000)}>
          Tua 1 phút
        </button>
        <button className='btn' onClick={() => tua(3600_000)}>
          Tua 1 giờ
        </button>
        <button className='btn' onClick={() => tua(6 * 3600_000)}>
          Tua 6 giờ
        </button>
        <button
          className='btn'
          onClick={() => {
            const r = rows.current.find((x) => x.alive);
            if (r) {
              r.alive = false;
              add(`gỡ "${r.name}" khỏi trang`, 'muted');
              force((n) => n + 1);
            }
          }}
        >
          Gỡ một nhãn khỏi trang
        </button>
        <button className='btn primary' onClick={reset}>
          Làm lại
        </button>
        <label className='switch'>
          <input type='checkbox' checked={fast} onChange={(e) => setFast(e.target.checked)} /> Cho phép nhịp 20 giây
        </label>
      </div>
      <div className='stats'>
        <Stat label='Thời gian đã tua' value={`${Math.floor(elapsed / 3600)}g ${Math.floor((elapsed % 3600) / 60)}p ${elapsed % 60}s`} />
        <Stat label='Số vòng lặp' value={loops} />
        <Stat label='Số lần ghi chữ' value={timer.writes} />
        <Stat label='Vòng sau' value={lastDelay == null ? 'không hẹn' : `${lastDelay / 1000}s`} />
      </div>
      <div className='grid' style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
        {rows.current.map((r) => (
          <div key={r.name} className='card' style={{ opacity: r.alive ? 1 : 0.4 }}>
            <div className='muted'>{r.name}</div>
            <b>{r.text}</b>
            <div className='muted' style={{ fontSize: 12 }}>
              aria-label: {r.aria || '…'}
            </div>
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
