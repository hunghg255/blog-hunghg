import { useEffect, useRef, useState } from 'react';
import { createEventProfiler, describePath, sameClockAsPerformance, type EventReport } from '../lib/eventProfiler';

const busy = (ms: number) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    /* chặn luồng chính có chủ đích */
  }
};

export default function EventProfilerDemo() {
  const [reports, setReports] = useState<EventReport[]>([]);
  const [handlerMs, setHandlerMs] = useState(20);
  const [sampleW, setSampleW] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const cfg = useRef({ handlerMs });
  cfg.current = { handlerMs };
  const weights = useRef<Record<string, number>>({ click: 1 }).current;
  weights.click = sampleW;
  const [clockOk] = useState(() => sameClockAsPerformance(new Event('probe').timeStamp, performance.now()));

  useEffect(() => {
    const prof = createEventProfiler({
      now: () => performance.now(),
      raf: (c) => requestAnimationFrame(c),
      timeout: (c, ms) => setTimeout(c, ms),
      weights,
      onReport: (r) => setReports((rs) => [r, ...rs].slice(0, 8)),
      describeTarget: (ev) => describePath((ev as unknown as Event).target as HTMLElement, 3),
    });
    // Hai handler cho cùng một click: một ở nút, một ở khung cha (sự kiện nổi bọt).
    const onButton = prof.wrap(() => busy(cfg.current.handlerMs));
    const onBox = prof.wrap(() => busy(5));
    const b = btn.current!;
    const c = box.current!;
    b.addEventListener('click', onButton);
    c.addEventListener('click', onBox);
    return () => {
      b.removeEventListener('click', onButton);
      c.removeEventListener('click', onBox);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lateDispatch = (waitMs: number) => {
    const ev = new MouseEvent('click', { bubbles: true });
    busy(waitMs); // sự kiện đã có timeStamp nhưng luồng chính còn bận
    btn.current!.dispatchEvent(ev);
  };

  const sampled = reports.length;
  return (
    <div className='page'>
      <p className='hint'>
        Mỗi click qua hai handler (nút và khung cha). Bảng chia độ trễ thành: chờ luồng chính, chạy handler, chờ khung hình, và một nhịp sau khung hình.
        Đồng hồ <code>event.timeStamp</code> trong trình duyệt này {clockOk ? 'cùng gốc' : 'không cùng gốc'} với <code>performance.now()</code>.
      </p>
      <div className='toolbar'>
        <label>
          Handler của nút chạy{' '}
          <select value={handlerMs} onChange={(e) => setHandlerMs(+e.target.value)}>
            {[2, 20, 80, 200].map((n) => (
              <option key={n} value={n}>
                {n} ms
              </option>
            ))}
          </select>
        </label>
        <label>
          Trọng số lấy mẫu{' '}
          <select value={sampleW} onChange={(e) => setSampleW(+e.target.value)}>
            {[1, 2, 5].map((n) => (
              <option key={n} value={n}>
                {n} (giữ 1/{n})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div ref={box} className='card' id='ep-box'>
        <div className='toolbar'>
          <button ref={btn} className='btn primary like'>
            Bấm tôi
          </button>
          <button className='btn' onClick={() => lateDispatch(120)}>
            Tạo click, bận 120 ms rồi mới giao
          </button>
        </div>
      </div>
      <div className='stats'>
        <span className='muted'>Bản ghi gần nhất: {sampled ? `${reports[0].total.toFixed(0)} ms trọn vẹn, trọng số ${reports[0].weight}` : 'chưa có'}</span>
      </div>
      <table className='ep-table' style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {['chờ luồng chính', 'handler (số)', 'chờ khung', 'sau khung', 'tổng', 'đầu khung', 'đích'].map((h) => (
              <th key={h} style={{ textAlign: 'left', borderBottom: '1px solid var(--border)', padding: 4 }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {reports.map((r, i) => (
            <tr key={i}>
              <td style={{ padding: 4, color: r.mainThreadWait > 50 ? 'var(--err)' : undefined }}>{r.mainThreadWait.toFixed(1)}</td>
              <td style={{ padding: 4 }}>
                {r.handlersRuntime.toFixed(1)} ({r.handlerCount})
              </td>
              <td style={{ padding: 4 }}>{r.frameWait.toFixed(1)}</td>
              <td style={{ padding: 4 }}>{r.afterFrameWait.toFixed(1)}</td>
              <td style={{ padding: 4 }}>
                <b>{r.total.toFixed(1)}</b>
              </td>
              <td style={{ padding: 4 }}>{r.firstInFrame ? 'có' : 'không'}</td>
              <td style={{ padding: 4, fontFamily: 'ui-monospace, monospace' }}>{r.target}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
