import { useRef, useState } from 'react';
import { SequenceSender, WaitFailedError, type Envelope } from '../lib/tgInvokeAfter';
import { Log, Stat, sleep, useLog } from './shared';
import './TgInvokeAfterDemo.css';

const TEXTS = ['Ê', 'tối nay', 'đi ăn', 'bún chả', 'không?', '7 giờ', 'quán cũ', 'nhé'];

/** Server giả. Gói tới không theo thứ tự; lệnh có `after` phải đợi lệnh đó chạy xong. */
function createServer(latency: number, rejectIndex: number | undefined, onRun: (text: string) => void) {
  const outcomes = new Map<number, { promise: Promise<boolean>; resolve: (ok: boolean) => void }>();
  const outcome = (id: number) => {
    let entry = outcomes.get(id);
    if (!entry) {
      let resolve!: (ok: boolean) => void;
      const promise = new Promise<boolean>((r) => (resolve = r));
      outcomes.set(id, (entry = { promise, resolve }));
    }
    return entry;
  };
  return async ({ id, after, payload }: Envelope<string>) => {
    await sleep(latency * (0.5 + Math.random() * 0.9));
    let ok = false;
    try {
      if (after !== undefined && !(await outcome(after).promise)) throw new WaitFailedError('lệnh trước hỏng');
      if (rejectIndex !== undefined && payload === TEXTS[rejectIndex]) throw new Error('bị từ chối');
      onRun(payload);
      ok = true;
    } finally {
      outcome(id).resolve(ok);
      await sleep(latency * (0.5 + Math.random() * 0.5));
    }
    return payload;
  };
}

interface Result {
  name: string;
  arrived: string[];
  ms: number;
}

export default function TgInvokeAfterDemo() {
  const [latency, setLatency] = useState(250);
  const [reject, setReject] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const runId = useRef(0);
  const { lines, add, clear } = useLog(12);

  const run = async () => {
    const id = ++runId.current;
    setBusy(true);
    setResults([]);
    clear();
    const rejectIndex = reject ? 2 : undefined;
    const measure = async (name: string, send: (server: ReturnType<typeof createServer>) => Promise<unknown>) => {
      const arrived: string[] = [];
      const startedAt = performance.now();
      await send(createServer(latency, rejectIndex, (text) => arrived.push(text)));
      if (id === runId.current) setResults((prev) => [...prev, { name, arrived, ms: performance.now() - startedAt }]);
    };
    await Promise.all([
      measure('Chờ từng tin', async (server) => {
        for (const [i, text] of TEXTS.entries()) await server({ id: i + 1, payload: text }).catch(() => {});
      }),
      measure('Gửi hết cùng lúc', (server) => Promise.allSettled(TEXTS.map((payload, i) => server({ id: i + 1, payload })))),
      measure('Gửi hết, kèm id tin trước', (server) => {
        const sender = new SequenceSender<string, string>((envelope) => {
          add(`gửi #${envelope.id} "${envelope.payload}"${envelope.after ? ` sau #${envelope.after}` : ''}`);
          return server(envelope);
        });
        return Promise.allSettled(TEXTS.map((text) => sender.send(text)));
      }),
    ]);
    if (id === runId.current) setBusy(false);
  };

  const expected = TEXTS.filter((_, i) => !(reject && i === 2)).join(' ');
  return (
    <div className='page'>
      <h1>Gửi tám tin liền tay</h1>
      <p className='hint'>Ba cách gửi trên cùng một mạng giả. Nhìn thứ tự server nhận được và tổng thời gian.</p>
      <div className='toolbar'>
        <button className='primary' onClick={() => void run()} disabled={busy}>
          {busy ? 'Đang gửi…' : 'Gửi tám tin'}
        </button>
        <label className='switch'>
          Trễ một chiều {latency}ms
          <input type='range' min={50} max={600} step={50} value={latency} onChange={(e) => setLatency(Number(e.target.value))} />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={reject} onChange={(e) => setReject(e.target.checked)} /> Server từ chối tin "đi ăn"
        </label>
      </div>
      <div className='tgia-rows'>
        {results.map((result) => (
          <div key={result.name} className='card'>
            <b>{result.name}</b>
            <p className={result.arrived.join(' ') === expected ? 'ok' : 'err'}>{result.arrived.join(' ')}</p>
            <Stat label='tổng thời gian' value={`${(result.ms / 1000).toFixed(1)}s`} />
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
