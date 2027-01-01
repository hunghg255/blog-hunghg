import { useEffect, useRef, useState } from 'react';
import { createPhaseScheduler, guardPhases, type Violation } from '../lib/tgStrictDom';
import { Log, Stat, useLog } from './shared';
import './TgStrictDomDemo.css';

const COUNT = 300;
const scheduler = createPhaseScheduler();

export default function TgStrictDomDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [strict, setStrict] = useState(true);
  const [violations, setViolations] = useState(0);
  const [times, setTimes] = useState<{ bad?: number; good?: number }>({});
  const { lines, add, clear } = useLog(12);
  // gom các lỗi giống nhau trong một lần chạy, để log đọc được
  const pendingRef = useRef(new Map<string, number>());

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !strict) return;
    const report = ({ kind, detail }: Violation) => {
      const key = kind === 'measure-in-mutate' ? `Đọc ${detail} trong pha ghi` : `Sửa DOM trong pha đo (${detail})`;
      const pending = pendingRef.current;
      if (!pending.size) {
        setTimeout(() => {
          let total = 0;
          for (const [text, count] of pending) {
            add(`${text}: ${count} lần`, 'err');
            total += count;
          }
          pending.clear();
          setViolations((current) => current + total);
        });
      }
      pending.set(key, (pending.get(key) ?? 0) + 1);
    };
    return guardPhases(root, scheduler.getPhase, report);
  }, [strict, add]);

  const bars = () => [...(rootRef.current?.children ?? [])] as HTMLElement[];

  /** Xen kẽ: đọc một cái, ghi một cái. Mỗi lần đọc sau khi ghi buộc trình duyệt tính lại layout. */
  const runBad = () =>
    scheduler.mutate(() => {
      const startedAt = performance.now();
      for (const bar of bars()) {
        const width = bar.offsetWidth;
        bar.style.height = `${6 + ((width * 7) % 23)}px`;
      }
      setTimes((current) => ({ ...current, bad: performance.now() - startedAt }));
    });

  /** Đọc hết rồi mới ghi. */
  const runGood = () =>
    scheduler.measure(() => {
      const startedAt = performance.now();
      const widths = bars().map((bar) => bar.offsetWidth);
      const measured = performance.now() - startedAt;
      scheduler.mutate(() => {
        const mutateAt = performance.now();
        bars().forEach((bar, i) => (bar.style.height = `${6 + ((widths[i] * 11) % 23)}px`));
        setTimes((current) => ({ ...current, good: measured + performance.now() - mutateAt }));
      });
    });

  const runStray = () => {
    const first = bars()[0];
    if (first) first.style.opacity = first.style.opacity === '0.3' ? '1' : '0.3'; // sửa thẳng, không qua scheduler
  };

  return (
    <div className='page tgsd'>
      <h1>Bắt lỗi đọc ghi layout xen kẽ ngay lúc dev</h1>
      <p className='hint'>
        {COUNT} thanh, mỗi thanh tự đo bề rộng rồi đổi chiều cao. Bật chế độ nghiêm ngặt thì ai đọc layout sai pha, hoặc sửa DOM
        ngoài pha ghi, sẽ bị ghi vào log.
      </p>
      <div className='toolbar'>
        <button onClick={runBad}>Xen kẽ đọc và ghi</button>
        <button className='primary' onClick={runGood}>
          Đọc hết rồi ghi
        </button>
        <button onClick={runStray}>Sửa DOM ngoài luồng</button>
        <label className='switch'>
          <input type='checkbox' checked={strict} onChange={(e) => setStrict(e.target.checked)} /> Chế độ nghiêm ngặt
        </label>
        <button
          onClick={() => {
            clear();
            setViolations(0);
          }}
        >
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='xen kẽ' value={times.bad === undefined ? '–' : `${times.bad.toFixed(1)}ms`} />
        <Stat label='tách pha' value={times.good === undefined ? '–' : `${times.good.toFixed(1)}ms`} />
        <Stat label='lỗi bắt được' value={violations} />
      </div>
      <div className='tgsd-bars' ref={rootRef}>
        {Array.from({ length: COUNT }, (_, i) => (
          <i key={i} style={{ width: 8 + ((i * 13) % 30) }} />
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
