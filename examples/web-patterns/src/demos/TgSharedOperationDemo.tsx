import { useEffect, useMemo, useRef, useState } from 'react';
import { SharedOperations } from '../lib/tgSharedOperation';
import { Log, Stat, useLog } from './shared';

const NAMES = ['Ô xem trước', 'Trình phát', 'Nút tải về'];
type State = 'idle' | 'waiting' | 'done' | 'left';

export default function TgSharedOperationDemo() {
  const shared = useMemo(() => new SharedOperations<string, string>(), []);
  const controllers = useRef<(AbortController | undefined)[]>([]);
  const [states, setStates] = useState<State[]>(['idle', 'idle', 'idle']);
  const [progress, setProgress] = useState<number>();
  const [stats, setStats] = useState({ started: 0, cancelled: 0 });
  const { lines, add } = useLog(12);
  const mark = (i: number, state: State) => setStates((prev) => prev.map((old, n) => (n === i ? state : old)));

  const download = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      setStats((s) => ({ ...s, started: s.started + 1 }));
      add('bắt đầu một lượt tải thật');
      let percent = 0;
      const timer = setInterval(() => {
        percent += 2;
        setProgress(percent);
        if (percent < 100) return;
        clearInterval(timer);
        setProgress(undefined);
        add('tải xong', 'ok');
        resolve('video');
      }, 100);
      signal.addEventListener('abort', () => {
        clearInterval(timer);
        setProgress(undefined);
        setStats((s) => ({ ...s, cancelled: s.cancelled + 1 }));
        add('không còn ai chờ: dừng tải thật', 'err');
        reject(signal.reason as Error);
      });
    });

  const join = (i: number) => {
    const controller = new AbortController();
    controllers.current[i] = controller;
    mark(i, 'waiting');
    add(`${NAMES[i]} cần video`);
    shared.join('video', download, controller.signal).then(
      () => mark(i, 'done'),
      () => mark(i, 'left'),
    );
  };
  const leave = (i: number) => {
    add(`${NAMES[i]} không cần nữa`, 'warn');
    controllers.current[i]?.abort();
  };
  useEffect(() => () => controllers.current.forEach((controller) => controller?.abort()), []);

  const label: Record<State, string> = { idle: 'chưa cần', waiting: 'đang chờ', done: 'đã có', left: 'đã rút' };
  return (
    <div className='page'>
      <h1>Ba nơi chờ chung một lượt tải</h1>
      <p className='hint'>Cho vài nơi cùng cần, rồi cho từng nơi rút lui. Lượt tải chỉ dừng khi nơi cuối cùng rút.</p>
      <div className='stats'>
        <Stat label='tiến độ' value={progress === undefined ? '–' : `${progress}%`} />
        <Stat label='lượt tải thật' value={stats.started} />
        <Stat label='lượt bị huỷ thật' value={stats.cancelled} />
      </div>
      <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
        {NAMES.map((name, i) => (
          <div key={name} className={`card ${states[i] === 'waiting' ? 'active' : ''}`} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <b style={{ flex: 1 }}>{name}</b>
            <span className='muted'>{label[states[i]]}</span>
            {states[i] === 'waiting' ? <button onClick={() => leave(i)}>Rút lui</button> : <button className='primary' onClick={() => join(i)}>Cần video</button>}
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
