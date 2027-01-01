import { useEffect, useRef, useState } from 'react';
import { CpuBudget, createThrottledRunner } from '../lib/tgCpuBudget';
import { Stat } from './shared';
import './TgCpuBudgetDemo.css';

const QUOTA = 300;

export default function TgCpuBudgetDemo() {
  const [limited, setLimited] = useState(true);
  const [cost, setCost] = useState(30);
  const costRef = useRef(cost);
  costRef.current = cost;
  const [view, setView] = useState({ used: 0, debt: 0, runs: 0, worst: 0, clicks: 0 });
  const [history, setHistory] = useState<number[]>([]);
  const barRef = useRef<HTMLDivElement>(null);
  const clickRef = useRef(() => {});

  useEffect(() => {
    let alive = true;
    let runs = 0;
    let clicks = 0;
    let gaps: number[] = [];
    // không giới hạn thì vẫn đo, chỉ là hạn mức quá lớn để chạm tới
    const budget = new CpuBudget({ quotaMs: limited ? QUOTA : 1e9, windowMs: 1000 });
    const meter = new CpuBudget({ quotaMs: 1e9, windowMs: 1000 });
    const run = createThrottledRunner(budget);

    // "widget" tham lam: mỗi 16ms lại muốn tính toán
    const widget = () => {
      if (!alive) return;
      const startedAt = performance.now();
      while (performance.now() - startedAt < costRef.current);
      meter.record(performance.now(), performance.now() - startedAt);
      runs++;
      setTimeout(() => run(widget), 16);
    };
    run(widget);
    clickRef.current = () => run(() => void clicks++, true);

    let last = performance.now();
    let raf = requestAnimationFrame(function tick() {
      const now = performance.now(); // lúc thật sự được chạy, không phải lúc trình duyệt hẹn
      gaps = [...gaps, now - last].slice(-60);
      last = now;
      if (barRef.current) barRef.current.style.transform = `translateX(${(Math.sin(now / 400) + 1) * 50}%)`;
      raf = requestAnimationFrame(tick);
    });
    const timer = setInterval(() => {
      const now = performance.now();
      const used = Math.round(meter.used(now));
      setView({ used, debt: Math.round(budget.getDebt()), runs, worst: Math.round(Math.max(0, ...gaps)), clicks });
      setHistory((current) => [...current, used].slice(-50));
      runs = 0;
    }, 500);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(timer);
    };
  }, [limited]);

  return (
    <div className='page tgcb'>
      <h1>Hạn mức CPU cho code không đáng tin</h1>
      <p className='hint'>
        Một widget cứ 16ms lại muốn chạy. Có hạn mức thì nó được tối đa {QUOTA}ms mỗi giây, phần còn lại của trang vẫn mượt. Kéo chi
        phí lên 400ms để thấy nợ.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={limited} onChange={(e) => setLimited(e.target.checked)} /> Có hạn mức
        </label>
        <label className='switch'>
          Mỗi lượt tốn {cost}ms
          <input type='range' min={5} max={400} step={5} value={cost} onChange={(e) => setCost(Number(e.target.value))} />
        </label>
        <button className='primary' onClick={() => clickRef.current()}>
          Bấm vào widget ({view.clicks})
        </button>
      </div>
      <div className='tgcb-track'>
        <div ref={barRef} className='tgcb-rail'>
          <i />
        </div>
      </div>
      <div className='stats'>
        <Stat label='CPU trong giây vừa rồi' value={`${view.used}ms`} />
        <Stat label='đang nợ' value={`${view.debt}ms`} />
        <Stat label='khung chậm nhất' value={`${view.worst}ms`} />
      </div>
      <div className='tgcb-chart' role='img' aria-label='Mức dùng CPU theo thời gian'>
        {history.map((used, i) => (
          <span key={i} className={used > QUOTA * 1.2 ? 'over' : ''} style={{ height: `${Math.min(100, used / 10)}%` }} />
        ))}
        <em style={{ height: `${QUOTA / 10}%` }}>hạn mức</em>
      </div>
    </div>
  );
}
