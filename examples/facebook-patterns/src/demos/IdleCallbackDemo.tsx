import { useEffect, useRef, useState } from 'react';
import { createFrameBudgetIdle, createNativeIdle, createPostFrameIdle, runInIdle, type IdleScheduler } from '../lib/idleCallback';
import { Stat, sleep } from './shared';
import './IdleCallbackDemo.css';

type Tab = 'jank' | 'queue';

export default function IdleCallbackDemo() {
  const [tab, setTab] = useState<Tab>('jank');
  return (
    <div className='page ic-demo'>
      <h1>requestIdleCallback tự viết: chạy lúc nào mới là "rảnh"?</h1>
      <div className='toolbar' role='tablist'>
        {(
          [
            ['jank', '1. Giật khung hình'],
            ['queue', '2. Huỷ và hàng đợi'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role='tab' aria-selected={tab === k} className={tab === k ? 'primary' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'jank' && <JankTab />}
      {tab === 'queue' && <QueueTab />}
    </div>
  );
}

const busy = (ms: number) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    /* giả lập việc nặng: tính toán, parse, ghi log */
  }
};

type Mode = 'native' | 'fb' | 'fixed' | 'timeout' | 'sync';
const MODES: Array<[Mode, string]> = [
  ['native', 'requestIdleCallback có sẵn'],
  ['fb', 'Polyfill kiểu bản gốc'],
  ['fixed', 'Polyfill bản sửa'],
  ['timeout', 'setTimeout(0) từng việc'],
  ['sync', 'Chạy một mạch'],
];

const timeoutScheduler: Pick<IdleScheduler, 'request'> = {
  request(cb) {
    return window.setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 0 }), 0);
  },
};

interface Result {
  mode: Mode;
  total: number;
  frames: number;
  worst: number;
  dropped: number;
  passes: number;
}

function JankTab() {
  const [mode, setMode] = useState<Mode>(createNativeIdle() ? 'native' : 'fixed');
  const [taskMs, setTaskMs] = useState(1);
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  const [frameMs, setFrameMs] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const bars = useRef<HTMLDivElement>(null);
  const deltas = useRef<number[]>([]);
  const recording = useRef<number[] | null>(null);

  // vòng rAF chạy liên tục: di chuyển hộp và đo khoảng cách giữa các frame
  useEffect(() => {
    let id = 0;
    let last = 0;
    let x = 0;
    const loop = (t: number) => {
      if (last) {
        const d = t - last;
        deltas.current.push(d);
        if (deltas.current.length > 120) deltas.current.shift();
        recording.current?.push(d);
        x = (x + d * 0.25) % 100;
        if (box.current) box.current.style.transform = `translateX(${x}cqw)`;
        if (bars.current) {
          const el = bars.current;
          el.replaceChildren(
            ...deltas.current.map((v) => {
              const b = document.createElement('i');
              b.style.height = `${Math.min(100, v * 2)}%`;
              if (v > 34) b.className = 'bad';
              else if (v > 20) b.className = 'meh';
              return b;
            }),
          );
        }
      }
      last = t;
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    const iv = setInterval(() => {
      const s = [...deltas.current].sort((a, b) => a - b);
      if (s.length > 10) setFrameMs(s[Math.floor(s.length / 2)]);
    }, 500);
    return () => {
      cancelAnimationFrame(id);
      clearInterval(iv);
    };
  }, []);

  const run = async () => {
    setRunning(true);
    await sleep(100);
    const items = Array.from({ length: 400 }, (_, i) => i);
    const work = () => busy(taskMs);
    recording.current = [];
    const t0 = performance.now();
    let passes = 1;
    if (mode === 'sync') items.forEach(work);
    else {
      const sched = mode === 'native' ? createNativeIdle() : mode === 'fb' ? createFrameBudgetIdle() : mode === 'fixed' ? createPostFrameIdle() : timeoutScheduler;
      if (!sched) {
        setRunning(false);
        return;
      }
      passes = (await runInIdle(sched, items, work)).passes;
    }
    const total = performance.now() - t0;
    await sleep(100); // để frame cuối được ghi
    const rec = recording.current ?? [];
    recording.current = null;
    const fm = frameMs || 1000 / 60;
    setResults((r) => [
      { mode, total, frames: rec.length, worst: Math.max(0, ...rec), dropped: rec.filter((d) => d > fm * 1.5).length, passes },
      ...r.slice(0, 5),
    ]);
    setRunning(false);
  };

  return (
    <section>
      <p className='hint'>
        400 việc nhỏ, mỗi việc {taskMs} ms, chạy trong lúc hộp xanh đang chuyển động. Cột đỏ là frame bị trễ. Bản gốc tính ngân sách
        cho màn hình 60 Hz (16,67 − 2 ms) và chạy việc ngay trong <code>requestAnimationFrame</code>, tức là trước khi trình duyệt vẽ
        frame đó. Bản sửa chạy sau khi vẽ và tính ngân sách theo khoảng frame đo được.
      </p>
      <div className='ic-stage'>
        <div ref={box} className='ic-box' />
      </div>
      <div ref={bars} className='ic-bars' aria-hidden />
      <div className='toolbar'>
        {MODES.map(([k, label]) => (
          <button key={k} className={mode === k ? 'primary' : ''} onClick={() => setMode(k)} disabled={k === 'native' && !createNativeIdle()}>
            {label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <label>
          Mỗi việc{' '}
          <select value={taskMs} onChange={(e) => setTaskMs(+e.target.value)}>
            {[0.5, 1, 2, 4].map((v) => (
              <option key={v} value={v}>
                {v} ms
              </option>
            ))}
          </select>
        </label>
        <button className='primary' onClick={run} disabled={running} data-testid='run-jank'>
          {running ? 'Đang chạy…' : 'Chạy 400 việc'}
        </button>
        <span className='muted'>Khoảng frame đo được: {frameMs ? `${frameMs.toFixed(1)} ms (~${Math.round(1000 / frameMs)} Hz)` : '…'}</span>
      </div>
      {results.length > 0 && (
        <table className='ic-table'>
          <thead>
            <tr>
              <th>Cách chạy</th>
              <th>Xong sau</th>
              <th>Lượt</th>
              <th>Frame trễ</th>
              <th>Frame dài nhất</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r, i) => (
              <tr key={i}>
                <td>{MODES.find((m) => m[0] === r.mode)?.[1]}</td>
                <td>{r.total.toFixed(0)} ms</td>
                <td>{r.passes}</td>
                <td className={r.dropped > r.frames / 4 ? 'err' : r.dropped ? 'warn' : 'ok'}>
                  {r.dropped}/{r.frames}
                </td>
                <td>{r.worst.toFixed(1)} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function QueueTab() {
  const [res, setRes] = useState<null | { fb: number; fixed: number; fbTimers: number; fixedTimers: number; ran: { fb: number; fixed: number } }>(null);
  const run = async () => {
    const fb = createFrameBudgetIdle();
    const fixed = createPostFrameIdle();
    const ran = { fb: 0, fixed: 0 };
    // đếm setTimeout còn treo: bọc tạm setTimeout/clearTimeout
    const live = { fb: new Set<unknown>(), fixed: new Set<unknown>() };
    const origSet = window.setTimeout;
    const origClear = window.clearTimeout;
    let side: 'fb' | 'fixed' = 'fb';
    window.setTimeout = ((fn: () => void, ms?: number) => {
      const s = side;
      const id: number = origSet(() => {
        live[s].delete(id);
        fn();
      }, ms);
      live[s].add(id);
      return id;
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id?: number) => {
      live.fb.delete(id);
      live.fixed.delete(id);
      origClear(id);
    }) as typeof window.clearTimeout;
    try {
      for (let i = 0; i < 5000; i++) {
        side = 'fb';
        const a = fb.request(() => ran.fb++, { timeout: 5000 });
        side = 'fixed';
        const b = fixed.request(() => ran.fixed++, { timeout: 5000 });
        // giống component mount rồi unmount ngay: 4/5 bị huỷ
        if (i % 5) {
          fb.cancel(a);
          fixed.cancel(b);
        }
      }
    } finally {
      window.setTimeout = origSet;
      window.clearTimeout = origClear;
    }
    await sleep(500);
    setRes({ fb: fb.footprint(), fixed: fixed.footprint(), fbTimers: live.fb.size, fixedTimers: live.fixed.size, ran });
  };
  return (
    <section>
      <p className='hint'>
        Xin 5.000 idle callback có <code>timeout</code>, huỷ ngay 4/5 số đó (component mount rồi unmount), rồi đợi chúng chạy hết. Bản
        gốc giữ callback trong một mảng chỉ dài ra (huỷ chỉ gán <code>null</code>) và không huỷ timer <code>setTimeout</code> của
        timeout.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={run} data-testid='run-queue'>
          Xin 5.000, huỷ 4.000
        </button>
      </div>
      {res && (
        <div className='stats'>
          <Stat label='callback đã chạy (gốc / sửa)' value={`${res.ran.fb} / ${res.ran.fixed}`} />
          <Stat label='ô hàng đợi bản gốc còn giữ' value={<span className='err'>{res.fb}</span>} />
          <Stat label='ô hàng đợi bản sửa còn giữ' value={<span className='ok'>{res.fixed}</span>} />
          <Stat label='timer còn treo (gốc / sửa)' value={`${res.fbTimers} / ${res.fixedTimers}`} />
        </div>
      )}
    </section>
  );
}
