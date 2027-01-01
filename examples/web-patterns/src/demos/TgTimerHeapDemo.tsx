import { useEffect, useRef, useState } from 'react';
import { TimerHeap, TimerQueue } from '../lib/tgTimerHeap';
import { Stat } from './shared';
import { Bars, breathe, num, timed, useRun, type Bar } from './tgPerf';
import './TgTimerHeapDemo.css';

const CELLS = 200;
const MOVES = 100_000;

export default function TgTimerHeapDemo() {
  const [bars, setBars] = useState<Bar[]>([]);
  const [count, setCount] = useState(10_000);
  const cells = useRef<(HTMLElement | null)[]>([]);
  const queue = useRef<TimerQueue | null>(null);
  const [stats, setStats] = useState({ set: 0, armed: 0 });
  const sets = useRef(0);

  useEffect(() => {
    const timers = new TimerQueue((key) => cells.current[key]?.classList.remove('on'));
    queue.current = timers;
    const tick = setInterval(() => setStats({ set: sets.current, armed: timers.armed }), 250);
    return () => {
      timers.clear();
      clearInterval(tick);
    };
  }, []);

  /** rê chuột qua ô: ô sáng lên, và hẹn giờ tắt của nó được dời lại */
  const touch = (key: number) => {
    cells.current[key]?.classList.add('on');
    queue.current?.set(key, 1200);
    sets.current++;
  };

  /** hai giây chạm loạn xạ, cho máy không có chuột */
  const storm = () => {
    const until = performance.now() + 2000;
    const step = (now: number) => {
      for (let i = 0; i < 10; i++) touch(Math.floor(Math.random() * CELLS));
      if (now < until) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const { busy, button } = useRun(async () => {
    const delays = Float64Array.from({ length: MOVES }, () => 60_000 + Math.random() * 60_000);
    const keys = Int32Array.from({ length: MOVES }, () => Math.floor(Math.random() * count));
    const handles: number[] = Array.from({ length: count }, (_, i) => window.setTimeout(() => {}, delays[i % MOVES]));
    const native = timed(() => {
      for (let i = 0; i < MOVES; i++) {
        clearTimeout(handles[keys[i]]);
        handles[keys[i]] = window.setTimeout(() => {}, delays[i]);
      }
    }, 3);
    handles.forEach((handle) => clearTimeout(handle));
    const result: Bar[] = [{ label: 'setTimeout thật', value: native }];
    for (const arity of [2, 4]) {
      await breathe();
      const heap = new TimerHeap(arity);
      for (let key = 0; key < count; key++) heap.set(key, delays[key % MOVES]);
      const value = timed(() => {
        for (let i = 0; i < MOVES; i++) heap.set(keys[i], delays[i]);
      }, 3);
      result.push({ label: `heap ${arity} con`, value, tone: 'ok' });
    }
    setBars(result);
  });

  return (
    <div className='page'>
      <h1>Nghìn hẹn giờ, một setTimeout</h1>
      <p className='hint'>Rê chuột qua lưới. Mỗi ô tự tắt 1,2 giây sau lần chạm cuối, và cả lưới dùng chung một setTimeout.</p>
      <div className='tgth' onPointerMove={(e) => e.target instanceof HTMLElement && e.target.dataset.key && touch(Number(e.target.dataset.key))}>
        {Array.from({ length: CELLS }, (_, key) => (
          <i key={key} data-key={key} ref={(el) => void (cells.current[key] = el)} />
        ))}
      </div>
      <div className='stats'>
        <Stat label='lần đặt hoặc dời' value={num(stats.set)} />
        <Stat label='lần gọi setTimeout thật' value={num(stats.armed)} />
      </div>
      <div className='toolbar'>
        <button onClick={storm}>Chạm ngẫu nhiên trong 2 giây</button>
      </div>
      <div className='toolbar'>
        <label className='switch'>
          Số hẹn giờ đang chờ
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={busy}>
            {[1_000, 10_000, 100_000].map((n) => (
              <option key={n} value={n}>
                {num(n)}
              </option>
            ))}
          </select>
        </label>
        {button(`Đo ${num(MOVES)} lần dời`)}
      </div>
      {bars.length > 0 && <Bars bars={bars} title={`Dời ${num(MOVES)} lần`} />}
    </div>
  );
}
