import { memo, useMemo, useReducer, useRef, useState } from 'react';
import { createFieldLoader, type Cell } from '../lib/fieldLoader';
import { Log, Stat, useLog } from './shared';
import './FieldLoaderDemo.css';

const COLUMNS = [
  { id: 'spend', label: 'Chi tiêu' },
  { id: 'impressions', label: 'Hiển thị' },
  { id: 'clicks', label: 'Lượt bấm' },
  { id: 'ctr', label: 'CTR' },
  { id: 'results', label: 'Kết quả' },
  { id: 'budget', label: 'Ngân sách' },
] as const;
type Field = (typeof COLUMNS)[number]['id'];

const ROWS = Array.from({ length: 60 }, (_, i) => `ad${String(i + 1).padStart(2, '0')}`);
const DELETED = new Set(['ad07', 'ad23']);
const PAGE = 8;

function fakeValue(key: string, f: Field): string {
  const n = parseInt(key.slice(2), 10);
  switch (f) {
    case 'spend':
      return (n * 137_000).toLocaleString('vi-VN') + ' ₫';
    case 'impressions':
      return (n * 3_210).toLocaleString('vi-VN');
    case 'clicks':
      return String(n * 41);
    case 'ctr':
      return ((41 / 3210) * 100).toFixed(2) + '%';
    case 'results':
      return String(n * 3);
    case 'budget':
      return (n % 3 === 0 ? 500_000 : 200_000).toLocaleString('vi-VN') + ' ₫';
  }
}

const renderCounts = new Map<string, number>();

const Row = memo(function Row({ id, cells, cols }: { id: string; cells: Record<string, Cell>; cols: Field[] }) {
  renderCounts.set(id, (renderCounts.get(id) ?? 0) + 1);
  return (
    <tr>
      <td>{id}</td>
      {cols.map((c) => {
        const cell = cells[c];
        return (
          <td key={c} className={cell.status}>
            {cell.status === 'value' ? String(cell.value) : cell.status === 'error' ? 'lỗi' : cell.status === 'loading' ? '…' : ''}
          </td>
        );
      })}
      <td className='muted'>{renderCounts.get(id)}</td>
    </tr>
  );
});

export default function FieldLoaderDemo() {
  const { lines, add } = useLog(30);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [cols, setCols] = useState<Field[]>(['spend', 'clicks', 'ctr']);
  const [top, setTop] = useState(0);
  const [chunk, setChunk] = useState(5);
  const [latency, setLatency] = useState(500);
  const latencyRef = useRef(latency);
  latencyRef.current = latency;

  const loader = useMemo(
    () =>
      createFieldLoader<string, Field>({
        chunkSize: chunk,
        load: async (keys, fields) => {
          add(`Request: ${keys.length} hàng × ${fields.length} cột (${keys[0]}…${keys[keys.length - 1]} | ${fields.join(', ')})`, 'muted');
          await new Promise((r) => setTimeout(r, latencyRef.current));
          const out: Record<string, Partial<Record<Field, unknown>>> = {};
          for (const k of keys) if (!DELETED.has(k)) out[k] = Object.fromEntries(fields.map((f) => [f, fakeValue(k, f)]));
          return out;
        },
        onChange: bump,
      }),
    [chunk, add],
  );

  const visible = ROWS.slice(top, top + PAGE);
  const toggle = (f: Field) => setCols((cs) => (cs.includes(f) ? cs.filter((c) => c !== f) : COLUMNS.map((c) => c.id).filter((c) => c === f || cs.includes(c))));
  const st = loader.stats();

  return (
    <div className='page fld-demo'>
      <p className='hint'>
        Bảng chỉ xin những ô đang hiện. Bật thêm cột hay cuộn xuống: chỉ ô mới được tải, gộp thành request hình chữ nhật. Cột cuối
        đếm số lần mỗi hàng render: hàng không đổi ô nào thì không render lại.
      </p>
      <div className='toolbar'>
        {COLUMNS.map((c) => (
          <label key={c.id} className='switch'>
            <input type='checkbox' checked={cols.includes(c.id)} onChange={() => toggle(c.id)} />
            {c.label}
          </label>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => setTop((t) => Math.max(0, t - PAGE))} disabled={top === 0}>
          Cuộn lên
        </button>
        <button className='btn' onClick={() => setTop((t) => Math.min(ROWS.length - PAGE, t + PAGE))} disabled={top + PAGE >= ROWS.length}>
          Cuộn xuống
        </button>
        <label>
          Hàng mỗi request{' '}
          <select value={chunk} onChange={(e) => setChunk(+e.target.value)}>
            {[3, 5, 25].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Máy chủ trả sau{' '}
          <select value={latency} onChange={(e) => setLatency(+e.target.value)}>
            <option value={150}>150 ms</option>
            <option value={500}>500 ms</option>
            <option value={1500}>1500 ms</option>
          </select>
        </label>
        <button className='btn' onClick={() => loader.clearErrors()}>
          Xoá ô lỗi
        </button>
        <button className='btn' onClick={() => loader.invalidate(visible[0])}>
          Tải lại hàng {visible[0]}
        </button>
      </div>
      <table className='fld-table'>
        <thead>
          <tr>
            <th>Quảng cáo</th>
            {cols.map((c) => (
              <th key={c}>{COLUMNS.find((x) => x.id === c)!.label}</th>
            ))}
            <th className='muted'>render</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((id) => (
            <Row key={id} id={id} cols={cols} cells={loader.getFields(id, cols)} />
          ))}
        </tbody>
      </table>
      <div className='stats'>
        <Stat label='request' value={st.requests} />
        <Stat label='ô được xin' value={st.cellsAsked} />
        <Stat label='ô nhận về' value={st.cellsReceived} />
        <Stat label='ô lấy thừa' value={st.overFetched} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
