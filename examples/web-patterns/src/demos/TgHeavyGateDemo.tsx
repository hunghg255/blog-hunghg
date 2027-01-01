import { useEffect, useRef, useState } from 'react';
import { createCalmQueue, createHeavyGate } from '../lib/tgHeavyGate';
import { Stat } from './shared';
import './TgHeavyGateDemo.css';

const ITEM_MS = 9;
const ITEMS = 60;

/** Giả lập render một tin nhắn: chiếm luồng chính thật, không phải setTimeout. */
function renderMessage() {
  const until = performance.now() + ITEM_MS;
  while (performance.now() < until);
}

interface Result {
  worst: number;
  slow: number;
  frames: number;
  doneAt: number;
}

export default function TgHeavyGateDemo() {
  const ballRef = useRef<HTMLDivElement>(null);
  const [useGate, setUseGate] = useState(true);
  const [running, setRunning] = useState(false);
  const [rendered, setRendered] = useState(0);
  const [results, setResults] = useState<{ gate?: Result; free?: Result }>({});
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => void (aliveRef.current = false);
  }, []);

  const start = () => {
    setRunning(true);
    setRendered(0);
    const gate = createHeavyGate(3000);
    const queue = createCalmQueue(gate);
    const DURATION = 1500;
    const startedAt = performance.now();
    const gaps: number[] = [];
    let last = startedAt;
    let animationDone = false;
    let workDone = 0;
    const end = useGate ? gate.begin() : () => {};

    const finish = () => {
      if (!animationDone || !workDone || !aliveRef.current) return;
      const result: Result = {
        worst: Math.round(Math.max(...gaps)),
        slow: gaps.filter((gap) => gap > 25).length,
        frames: gaps.length,
        doneAt: Math.round(workDone - startedAt),
      };
      setResults((current) => ({ ...current, [useGate ? 'gate' : 'free']: result }));
      setRunning(false);
    };

    const step = () => {
      const now = performance.now(); // lúc thật sự được chạy, không phải lúc trình duyệt hẹn
      gaps.push(now - last);
      last = now;
      const progress = Math.min(1, (now - startedAt) / DURATION);
      const eased = progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2;
      if (ballRef.current) ballRef.current.style.transform = `translateX(${eased * 100}%)`;
      if (progress < 1 && aliveRef.current) {
        requestAnimationFrame(step);
        return;
      }
      end();
      animationDone = true;
      finish();
    };
    requestAnimationFrame(step);

    const work = () => {
      renderMessage();
      if (aliveRef.current) setRendered((count) => count + 1);
    };
    if (useGate) {
      void queue.add(Array.from({ length: ITEMS }), work).then(() => {
        workDone = performance.now();
        finish();
      });
    } else {
      // mỗi tin tới trong một task riêng, như từ WebSocket
      let left = ITEMS;
      const timer = setInterval(() => {
        work();
        work();
        left -= 2;
        if (left <= 0) {
          clearInterval(timer);
          workDone = performance.now();
          finish();
        }
      }, 40);
    }
  };

  return (
    <div className='page tghg'>
      <h1>Cổng chặn việc nặng khi có animation</h1>
      <p className='hint'>
        Ô xanh trượt trong 1,5 giây. Cùng lúc đó {ITEMS} tin nhắn tới, mỗi tin tốn {ITEM_MS}ms của luồng chính. Chạy thử cả hai
        cách rồi so "khung chậm nhất".
      </p>
      <div className='toolbar'>
        <button className='primary' disabled={running} onClick={start}>
          {running ? 'Đang chạy…' : 'Chạy'}
        </button>
        <label className='switch'>
          <input type='checkbox' checked={useGate} disabled={running} onChange={(e) => setUseGate(e.target.checked)} /> Dùng cổng
        </label>
      </div>
      <div className='tghg-track'>
        <div className='tghg-rail' ref={ballRef}>
          <div className='tghg-ball' />
        </div>
      </div>
      <div className='tghg-progress' aria-label='Số tin đã xử lý'>
        <span style={{ width: `${(rendered / ITEMS) * 100}%` }} />
      </div>
      <p className='muted'>
        Đã xử lý {rendered}/{ITEMS} tin
      </p>
      <div className='tghg-compare'>
        {(['free', 'gate'] as const).map((key) => (
          <section key={key} className='card'>
            <h2>{key === 'gate' ? 'Có cổng' : 'Không cổng'}</h2>
            <div className='stats'>
              <Stat label='khung chậm nhất' value={results[key] ? `${results[key].worst}ms` : '–'} />
              <Stat label='khung trên 25ms' value={results[key] ? `${results[key].slow}/${results[key].frames}` : '–'} />
              <Stat label='xử lý xong sau' value={results[key] ? `${results[key].doneAt}ms` : '–'} />
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
