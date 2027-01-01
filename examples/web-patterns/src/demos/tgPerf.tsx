import { useState, type ReactNode } from 'react';
import './tgPerf.css';

export interface Bar {
  label: string;
  value: number;
  /** chữ hiện bên phải, mặc định là ms */
  text?: string;
  tone?: 'ok' | 'err';
}

/** Thanh ngang so sánh, dài theo giá trị lớn nhất. */
export function Bars({ bars, title }: { bars: Bar[]; title?: ReactNode }) {
  const top = Math.max(...bars.map((bar) => bar.value), 1e-9);
  return (
    <section className='card tgpf'>
      {title && <b>{title}</b>}
      {bars.map((bar) => (
        <div key={bar.label} className='tgpf-row'>
          <span>{bar.label}</span>
          <i className={bar.tone} style={{ width: `${Math.max(0.5, (bar.value / top) * 100)}%` }} />
          <em>{bar.text ?? ms(bar.value)}</em>
        </div>
      ))}
    </section>
  );
}

export const ms = (value: number) => `${value.toLocaleString('vi-VN', { maximumFractionDigits: value < 1 ? 3 : value < 100 ? 1 : 0 })} ms`;
export const num = (value: number, digits = 0) => value.toLocaleString('vi-VN', { maximumFractionDigits: digits });
export const mb = (bytes: number) => `${num(bytes / 1e6, bytes < 1e7 ? 1 : 0)} MB`;

/** Trung vị của vài lần chạy: một lần chậm vì dọn rác không làm lệch kết quả. */
export function timed(run: () => unknown, repeat = 5) {
  const times = Array.from({ length: repeat }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  });
  return times.sort((a, b) => a - b)[repeat >> 1];
}

/** Nhường một khung hình, để nút kịp đổi sang "Đang đo…" và trang không đứng giữa các phép đo. */
export const breathe = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

/** Trạng thái "đang đo" cho một nút bấm. */
export function useRun(job: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    setError('');
    await breathe();
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  const button = (label = 'Đo') => (
    <>
      <button className='primary' onClick={() => void run()} disabled={busy}>
        {busy ? 'Đang đo…' : label}
      </button>
      {error && <span className='err'>{error}</span>}
    </>
  );
  return { busy, button };
}
