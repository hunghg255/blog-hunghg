import { useState } from 'react';
import {
  encodeTrace,
  fbCompressStringToSnappyBase64,
  snappyCompress,
  snappyUncompress,
  streamCompress,
  streamDecompress,
  supportsCompressionStream,
  toBase64,
  type SnappyToken,
  type TraceEvent,
} from '../lib/logCompression';
import { Stat } from './shared';
import './LogCompressionDemo.css';

type Tab = 'sizes' | 'tokens' | 'trace';

export default function LogCompressionDemo() {
  const [tab, setTab] = useState<Tab>('sizes');
  return (
    <div className='page lc-demo'>
      <h1>Nén log trước khi gửi: Snappy viết bằng JS và CompressionStream</h1>
      <div className='toolbar' role='tablist'>
        {(
          [
            ['sizes', '1. So kích thước'],
            ['tokens', '2. Snappy làm gì'],
            ['trace', '3. Trace và thời gian delta'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role='tab' aria-selected={tab === k} className={tab === k ? 'primary' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'sizes' && <SizesTab />}
      {tab === 'tokens' && <TokensTab />}
      {tab === 'trace' && <TraceTab />}
    </div>
  );
}

const enc = new TextEncoder();
const kb = (n: number) => (n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);
const pct = (n: number, base: number) => `${Math.round((n / base) * 100)}%`;

function makeLogs(n: number, vietnamese: boolean) {
  const pages = ['/feed', '/groups/123', '/watch', '/marketplace'];
  const evs = ['impression', 'click', 'vpv', 'scroll'];
  const t0 = 1765600000000;
  return Array.from({ length: n }, (_, i) => ({
    event: evs[i % 4],
    time: t0 + i * 137 + ((i * 7919) % 50),
    page: pages[(i >> 2) % 4],
    story_id: `S${100000 + ((i * 2654435761) % 900000)}`,
    pos: i,
    viewport: { w: 1280, h: 720 },
    ...(vietnamese ? { label: i % 2 ? 'Đã xem bài viết' : 'Bấm nút Thích' } : { label: i % 2 ? 'story_seen' : 'like_click' }),
  }));
}

interface Row {
  name: string;
  bytes: number | null;
  ms?: number;
  note?: string;
  tone?: 'ok' | 'warn' | 'err';
}

function SizesTab() {
  const [n, setN] = useState(500);
  const [vi, setVi] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [raw, setRaw] = useState(0);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const json = JSON.stringify(makeLogs(n, vi));
    const bytes = enc.encode(json);
    const out: Row[] = [];
    let t = performance.now();
    const sn = snappyCompress(bytes);
    const snMs = performance.now() - t;
    const ok = snappyUncompress(sn).every((b, i) => b === bytes[i]);
    out.push({ name: 'Snappy (nhị phân)', bytes: sn.length, ms: snMs, note: ok ? 'giải nén lại khớp' : 'giải nén SAI', tone: ok ? 'ok' : 'err' });
    out.push({ name: 'Snappy + base64 (UTF-8)', bytes: toBase64(sn).length, note: 'base64 thêm 33%' });
    t = performance.now();
    const fb = fbCompressStringToSnappyBase64(json);
    const fbMs = performance.now() - t;
    out.push(
      fb == null
        ? { name: 'Như bản gốc (charCode, bỏ cuộc khi > 127)', bytes: null, ms: fbMs, note: 'có ký tự ngoài ASCII: trả null', tone: 'warn' }
        : { name: 'Như bản gốc (charCode, bỏ cuộc khi > 127)', bytes: fb.length, ms: fbMs, note: 'toàn ASCII nên chạy được' },
    );
    for (const f of ['deflate', 'gzip'] as const) {
      if (!supportsCompressionStream(f)) {
        out.push({ name: `CompressionStream("${f}")`, bytes: null, note: 'trình duyệt không hỗ trợ', tone: 'warn' });
        continue;
      }
      t = performance.now();
      const z = await streamCompress(bytes, f);
      const ms = performance.now() - t;
      const back = await streamDecompress(z, f);
      const same = back.length === bytes.length && back.every((b, i) => b === bytes[i]);
      out.push({ name: `CompressionStream("${f}")`, bytes: z.length, ms, note: same ? 'giải nén lại khớp' : 'giải nén SAI', tone: same ? 'ok' : 'err' });
    }
    setRaw(bytes.length);
    setRows(out);
    setBusy(false);
  };
  return (
    <section>
      <p className='hint'>
        Một lô log hành vi (impression, click…) có rất nhiều chuỗi lặp lại: tên field, tên trang, cùng một prefix id. Đó là thứ
        Snappy và deflate ăn được. Bật "có tiếng Việt" để thấy hàm của bản gốc trả <code>null</code> ngay khi gặp một ký tự ngoài ASCII.
      </p>
      <div className='toolbar'>
        <label>
          Số event: <b>{n}</b>{' '}
          <input type='range' min={20} max={5000} step={20} value={n} onChange={(e) => setN(+e.target.value)} />
        </label>
        <label>
          <input type='checkbox' checked={vi} onChange={(e) => setVi(e.target.checked)} /> có tiếng Việt trong log
        </label>
        <button className='primary' onClick={run} disabled={busy} data-testid='run-sizes'>
          {busy ? 'Đang nén…' : 'Nén'}
        </button>
      </div>
      {rows && (
        <>
          <div className='stats'>
            <Stat label='JSON gốc (UTF-8)' value={kb(raw)} />
            <Stat label='số event' value={n} />
          </div>
          <table className='lc-table'>
            <thead>
              <tr>
                <th>Cách nén</th>
                <th>Kích thước</th>
                <th>So với gốc</th>
                <th>Thời gian</th>
                <th>Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{r.bytes == null ? '—' : kb(r.bytes)}</td>
                  <td>
                    {r.bytes != null && (
                      <span className='lc-bar'>
                        <i style={{ width: pct(Math.min(r.bytes, raw), raw) }} />
                        {pct(r.bytes, raw)}
                      </span>
                    )}
                  </td>
                  <td>{r.ms == null ? '' : `${r.ms.toFixed(1)} ms`}</td>
                  <td className={r.tone}>{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

function TokensTab() {
  const [text, setText] = useState('{"event":"click","page":"/feed"},{"event":"click","page":"/feed"},{"event":"vpv","page":"/feed"}');
  const bytes = enc.encode(text);
  const packed = snappyCompress(bytes);
  const tokens: SnappyToken[] = [];
  snappyUncompress(packed, tokens);
  const dec = new TextDecoder();
  return (
    <section>
      <p className='hint'>
        Snappy chỉ có hai lệnh: <b>literal</b> (chép nguyên mấy byte mới) và <b>copy</b> (lấy lại đoạn đã gặp cách đây <i>offset</i>{' '}
        byte, dài <i>length</i>). Không có Huffman như deflate nên nén kém hơn nhưng rất nhanh và mã ngắn, viết bằng JS được. Sửa câu
        bên dưới để xem các lệnh.
      </p>
      <textarea className='lc-input' value={text} onChange={(e) => setText(e.target.value)} rows={3} spellCheck={false} />
      <div className='stats'>
        <Stat label='byte gốc' value={bytes.length} />
        <Stat label='byte sau Snappy' value={packed.length} />
        <Stat label='lệnh' value={tokens.length} />
      </div>
      <div className='lc-tokens'>
        {tokens.map((t, i) => {
          const s = dec.decode(bytes.subarray(t.start, t.start + t.length));
          return t.type === 'literal' ? (
            <span key={i} className='lc-tok lit' title={`literal ${t.length} byte`}>
              {s}
            </span>
          ) : (
            <span key={i} className='lc-tok copy' title={`copy ${t.length} byte, lùi ${t.offset}`}>
              {s}
              <sub>
                ←{t.offset}×{t.length}
              </sub>
            </span>
          );
        })}
      </div>
      <code className='lc-hex'>{[...packed].map((b) => b.toString(16).padStart(2, '0')).join(' ')}</code>
    </section>
  );
}

function makeTrace(n: number, vi: boolean) {
  const start = 1765600000123.456;
  const types = ['mark', 'resource', 'longtask', 'qpl'];
  let t = start;
  const events: TraceEvent[] = [];
  for (let i = 0; i < n; i++) {
    t += Math.random() * 20; // khoảng cách ngẫu nhiên tới 20 ms
    events.push({ t, type: types[i % 4], args: [i % 4 === 1 ? '/static/app.js' : vi && i % 50 === 0 ? 'Đang tải bảng tin' : 'feed_load', i] });
  }
  // vài event trước khi trace bắt đầu (ví dụ resource timing từ lúc tải trang)
  events.unshift({ t: start - 500, type: 'resource', args: ['/early.css', -1] });
  return { header: { start, end: t, marker: 'feed_load' }, events };
}

function TraceTab() {
  const [n, setN] = useState(2000);
  const [vi, setVi] = useState(false);
  const [res, setRes] = useState<null | { abs: number[]; delta: number[]; fb: string | null; sample: string }>(null);
  const run = async () => {
    const { header, events } = makeTrace(n, vi);
    const sizes = async (s: string) => {
      const b = enc.encode(s);
      const z = supportsCompressionStream() ? (await streamCompress(b)).length : NaN;
      return [b.length, snappyCompress(b).length, z];
    };
    const absText = encodeTrace(header, events, false);
    const deltaText = encodeTrace(header, events, true);
    setRes({
      abs: await sizes(absText),
      delta: await sizes(deltaText),
      fb: fbCompressStringToSnappyBase64(deltaText),
      sample: deltaText.split('\n').slice(0, 5).join('\n'),
    });
  };
  return (
    <section>
      <p className='hint'>
        Một trace hiệu năng ghi hàng nghìn event, mỗi event có thời điểm tính bằng micro giây. Ghi <b>khoảng cách so với event trước</b>{' '}
        thay vì thời điểm tuyệt đối thì số ngắn đi nhiều và hay lặp lại, nén tốt hơn hẳn. Event nằm ngoài khoảng của trace bị bỏ.
      </p>
      <div className='toolbar'>
        <label>
          Số event: <b>{n}</b> <input type='range' min={100} max={20000} step={100} value={n} onChange={(e) => setN(+e.target.value)} />
        </label>
        <label>
          <input type='checkbox' checked={vi} onChange={(e) => setVi(e.target.checked)} /> có một tên event tiếng Việt
        </label>
        <button className='primary' onClick={run} data-testid='run-trace'>
          Tạo trace
        </button>
      </div>
      {res && (
        <>
          <table className='lc-table'>
            <thead>
              <tr>
                <th>Thời gian ghi dạng</th>
                <th>Gốc</th>
                <th>Snappy</th>
                <th>deflate</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>tuyệt đối (µs)</td>
                {res.abs.map((v, i) => (
                  <td key={i}>{Number.isNaN(v) ? '—' : kb(v)}</td>
                ))}
              </tr>
              <tr>
                <td>delta so với event trước</td>
                {res.delta.map((v, i) => (
                  <td key={i} className='ok'>
                    {Number.isNaN(v) ? '—' : kb(v)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <pre className='lc-pre'>{res.sample}</pre>
          <p className={res.fb == null ? 'err' : 'ok'} data-testid='trace-fb'>
            {res.fb == null
              ? 'Hàm nén của bản gốc trả null vì trace có ký tự ngoài ASCII: trace bị đánh dấu xong nhưng không được gửi, không có log lỗi nào.'
              : `Hàm nén của bản gốc chạy được: ${kb(res.fb.length)} base64.`}
          </p>
        </>
      )}
    </section>
  );
}
