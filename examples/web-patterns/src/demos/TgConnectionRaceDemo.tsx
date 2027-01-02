import { useEffect, useRef, useState } from 'react';
import { raceRoutes, type Route } from '../lib/tgConnectionRace';
import './TgConnectionRaceDemo.css';

const SPAN = 4000;
const START = [
  { name: 'TCP', priority: 2, ms: 1400, broken: false },
  { name: 'HTTP', priority: 1, ms: 700, broken: false },
  { name: 'TCP qua IPv6', priority: 1, ms: 2600, broken: false },
];
type State = 'wait' | 'open' | 'broken' | 'used' | 'closed';

export default function TgConnectionRaceDemo() {
  const [routes, setRoutes] = useState(START);
  const [grace, setGrace] = useState(1000);
  const [run, setRun] = useState<{ start: number; states: Record<string, { state: State; at: number }>; message: string }>();
  const [now, setNow] = useState(0);
  const running = useRef(false);

  const update = (index: number, change: Partial<(typeof START)[number]>) => setRoutes((list) => list.map((route, i) => (i === index ? { ...route, ...change } : route)));

  const start = async () => {
    if (running.current) return;
    running.current = true;
    const begin = performance.now();
    const passed = () => performance.now() - begin;
    const mark = (name: string, state: State) => setRun((r) => r && { ...r, states: { ...r.states, [name]: { state, at: passed() } } });
    setRun({ start: begin, states: {}, message: 'Đang mở cả ba đường…' });
    const list: Route<string>[] = routes.map(({ name, priority, ms, broken }) => ({
      name,
      priority,
      connect: (signal) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            mark(name, broken ? 'broken' : 'open');
            if (broken) reject(new Error(name));
            else resolve(name);
          }, ms);
          signal.addEventListener('abort', () => clearTimeout(timer));
        }),
    }));
    let message: string;
    try {
      const { connection } = await raceRoutes(list, { grace, timeout: SPAN, close: (name) => mark(name, 'closed') });
      mark(connection, 'used');
      message = `Dùng ${connection} sau ${Math.round(passed())} ms.`;
    } catch (error) {
      message = `${(error as Error).message}.`;
    }
    setNow(passed());
    setRun((r) => r && { ...r, message });
    running.current = false;
  };

  const active = !!run && run.message.startsWith('Đang');
  useEffect(() => {
    if (!active) return;
    let frame = requestAnimationFrame(function tick() {
      setNow(performance.now() - run.start);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [active, run?.start]);

  return (
    <div className='page'>
      <h1>Đua kết nối, nhưng biết chờ</h1>
      <p className='hint'>TCP được ưu tiên hơn. Kéo độ trễ, cho một đường hỏng, rồi đổi thời gian chờ thêm để xem đường nào được dùng.</p>
      <div className='tgcr'>
        {routes.map((route, i) => {
          const result = run?.states[route.name];
          const width = run ? Math.min(result ? result.at : now, route.ms) : 0;
          return (
            <div key={route.name} className='card'>
              <b>
                {route.name} <small>ưu tiên {route.priority}</small>
              </b>
              <input aria-label={`Độ trễ ${route.name}`} type='range' min={100} max={3500} step={100} value={route.ms} onChange={(e) => update(i, { ms: Number(e.target.value) })} />
              <span>{route.ms} ms</span>
              <label className='switch'>
                <input type='checkbox' checked={route.broken} onChange={(e) => update(i, { broken: e.target.checked })} /> hỏng
              </label>
              <div className='tgcr-track'>
                <i data-state={result?.state ?? 'wait'} style={{ width: `${(width / SPAN) * 100}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className='toolbar'>
        <label>
          Chờ thêm{' '}
          <select value={grace} onChange={(e) => setGrace(Number(e.target.value))}>
            <option value={0}>0 ms (đua thuần)</option>
            <option value={500}>500 ms</option>
            <option value={1000}>1.000 ms</option>
            <option value={2000}>2.000 ms (như Telegram)</option>
          </select>
        </label>
        <button className='primary' onClick={() => void start()} disabled={active}>
          Kết nối
        </button>
      </div>
      <p role='status'>{run?.message ?? 'Chưa chạy.'}</p>
    </div>
  );
}
