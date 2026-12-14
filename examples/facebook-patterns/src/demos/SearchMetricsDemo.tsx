import { useMemo, useRef, useState } from 'react';
import { createSearchSession, type Stat } from '../lib/searchMetrics';

const CITIES = ['Hà Nội', 'Hải Phòng', 'Hạ Long', 'Hà Giang', 'Huế', 'Hội An', 'Hồ Chí Minh', 'Đà Nẵng', 'Đà Lạt', 'Cần Thơ', 'Nha Trang', 'Vũng Tàu'];
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

export default function SearchMetricsDemo() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const [redact, setRedact] = useState(false);
  const [sent, setSent] = useState<Record<string, Stat>[]>([]);
  const [sid, setSid] = useState(0);
  const redactRef = useRef(redact);
  redactRef.current = redact;
  const seq = useRef(0);

  const session = useMemo(
    () =>
      createSearchSession({
        send: (p) => setSent((s) => [p, ...s].slice(0, 4)),
        redact: (x) => (redactRef.current ? `len:${x.length}` : x),
        extra: { surface: 'demo' },
        onReset: (id) => setSid(id),
      }),
    [],
  );

  const search = (value: string) => {
    setQ(value);
    if (!session.isActive()) session.start();
    session.queryBegin(value);
    const started = performance.now();
    const rid = `req-${++seq.current}`;
    session.requestStarted(value, rid);
    // Mạng giả: query ngắn trả lời chậm hơn, nên kết quả có thể về sai thứ tự.
    setTimeout(() => {
      session.queryComplete(performance.now() - started);
      const list = CITIES.filter((c) => fold(c).includes(fold(value)));
      session.results(value, list.length);
      setResults(list);
      setActive(0);
    }, 120 + 300 / (value.length + 1));
  };

  const choose = (i: number, withMouse: boolean) => {
    if (!results[i]) return;
    session.select({ id: results[i], type: 'city', position: i, withMouse });
    session.end();
    setQ(results[i]);
    setResults([]);
  };

  return (
    <div className='page'>
      <p className='hint'>
        Focus và gõ để bắt đầu một phiên. Thử gõ "hanoi" rồi xoá lùi còn "ha" trước khi chọn: <code>last_not_backspaced_query</code> vẫn giữ "hanoi". Esc
        tạm dừng (gửi nhưng giữ phiên), chọn một dòng thì gửi và mở phiên mới.
      </p>
      <div className='toolbar'>
        <input
          value={q}
          placeholder='Tìm thành phố…'
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, results.length - 1));
            else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
            else if (e.key === 'Enter') choose(active, false);
            else if (e.key === 'Escape') {
              session.pause({ closed_by: 'escape' });
              setResults([]);
            }
          }}
          style={{ minWidth: 240 }}
        />
        <label className='switch'>
          <input type='checkbox' checked={redact} onChange={(e) => setRedact(e.target.checked)} /> Không gửi nguyên văn query
        </label>
        <span className='muted'>sid {sid}</span>
      </div>
      {results.length > 0 && (
        <div className='card' style={{ maxWidth: 300 }}>
          {results.map((r, i) => (
            <div key={r} onMouseDown={() => choose(i, true)} style={{ padding: '2px 6px', cursor: 'pointer', background: i === active ? 'rgba(125,211,252,.18)' : undefined }}>
              {r}
            </div>
          ))}
        </div>
      )}
      {sent.map((p, i) => (
        <pre key={i} className='card' style={{ fontSize: 12, whiteSpace: 'pre-wrap', opacity: i ? 0.6 : 1 }}>
          {JSON.stringify(p, null, 1)}
        </pre>
      ))}
    </div>
  );
}
