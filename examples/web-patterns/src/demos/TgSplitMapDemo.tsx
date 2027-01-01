import { useState } from 'react';
import { Stat } from './shared';
import './TgSplitMapDemo.css';

interface Result {
  kind: 'native' | 'split';
  count: number;
  slow: { at: number; ms: number }[];
  total: number;
  worst: number;
}

/** Mỗi lần đo một worker mới, để rác của lần trước không tính vào lần sau. */
const measure = (kind: Result['kind'], count: number) =>
  new Promise<Result>((resolve, reject) => {
    const worker = new Worker(new URL('../lib/tgSplitMap.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Result>) => {
      worker.terminate();
      resolve(data);
    };
    worker.onerror = (event) => reject(new Error(event.message));
    worker.postMessage({ kind, count });
  });

export default function TgSplitMapDemo() {
  const [count, setCount] = useState(1_500_000);
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setResults([]);
    const native = await measure('native', count);
    setResults([native]);
    setResults([native, await measure('split', count)]);
    setBusy(false);
  };
  const scale = Math.max(16, ...results.map((result) => result.worst));

  return (
    <div className='page'>
      <h1>Lần ghi chậm nhất mất bao lâu?</h1>
      <p className='hint'>Ghi lần lượt từng khoá vào Map và đo từng lần. Mỗi vạch là một lần ghi lâu hơn 1ms. Đo thật trên máy bạn, chạy trong worker.</p>
      <div className='toolbar'>
        <label className='switch'>
          Số khoá
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={busy}>
            {[300_000, 800_000, 1_500_000, 3_000_000].map((n) => (
              <option key={n} value={n}>
                {n.toLocaleString('vi-VN')}
              </option>
            ))}
          </select>
        </label>
        <button className='primary' onClick={() => void run()} disabled={busy}>
          {busy ? 'Đang đo…' : 'Đo'}
        </button>
      </div>
      {results.map((result) => (
        <section key={result.kind} className='card tgsm'>
          <b>{result.kind === 'native' ? 'Map của trình duyệt' : 'SplitMap: tách dần thành 256 ngăn'}</b>
          <svg viewBox='0 0 1000 120' preserveAspectRatio='none' role='img' aria-label={`lần chậm nhất ${result.worst.toFixed(1)}ms`}>
            <line x1='0' x2='1000' y1={120 - (16.7 / scale) * 116} y2={120 - (16.7 / scale) * 116} />
            {result.slow.map(({ at, ms }) => (
              <rect key={at} x={(at / result.count) * 1000} y={120 - (ms / scale) * 116} width='3' height={(ms / scale) * 116} />
            ))}
          </svg>
          <div className='stats'>
            <Stat label='lần ghi chậm nhất' value={`${result.worst.toFixed(1)}ms`} />
            <Stat label='số lần lâu hơn 1ms' value={result.slow.length} />
            <Stat label='tổng thời gian' value={`${Math.round(result.total)}ms`} />
          </div>
        </section>
      ))}
      <p className='hint'>Đường gạch ngang là 16,7ms, một khung hình ở 60fps.</p>
    </div>
  );
}
