import { useState } from 'react';
import { RouteError, TypedRequest, isInt, isIntLegacy, type RouteSpec } from '../lib/routeParse';
import { Log, Stat, useLog } from './shared';

const TEMPLATE = '/video/{video_id}/{?tab}';
const SPEC: RouteSpec = {
  video_id: { type: 'FBID', required: true },
  tab: { type: 'String' },
  t: { type: 'Int', defaultValue: '0' },
  ids: { type: 'FBIDVector' },
  tags: { type: 'IntSet' },
  autoplay: { type: 'Bool' },
  quality: { type: 'Enum', enumType: 1 },
};

const PRESETS = [
  '/video/1234567890123456789?t=95&ids=11,22,33&tags=3,1,2,1&autoplay=1',
  '/video/123/comments?t=12abc',
  '/video/123?autoplay=false&quality=hd',
  '/video?t=1',
  '/watch/123',
];

interface Row {
  name: string;
  type: string;
  value: string;
}

export default function RouteParseDemo() {
  const { lines, add, clear } = useLog(30);
  const [url, setUrl] = useState(PRESETS[0]);
  const [rows, setRows] = useState<Row[]>([]);
  const [rawT, setRawT] = useState<string | null>(null);

  function parse(u: string) {
    setUrl(u);
    const parsed = new URL(u, 'https://example.com');
    const query = Object.fromEntries(parsed.searchParams);
    setRawT(query.t ?? null);
    try {
      const req = new TypedRequest(TEMPLATE, SPEC, parsed.pathname, query);
      const out: Row[] = [];
      for (const [name, p] of Object.entries(SPEC)) {
        try {
          const v = p.required || p.type === 'Bool' || p.defaultValue != null ? req.get(name, p.type) : req.getOptional(name, p.type);
          out.push({ name, type: p.type, value: JSON.stringify(v) });
        } catch (e) {
          out.push({ name, type: p.type, value: `lỗi: ${(e as Error).message}` });
        }
      }
      setRows(out);
      add(`đọc ${u}: ${out.filter((r) => !r.value.startsWith('lỗi')).length}/${out.length} tham số đọc được`, 'ok');
    } catch (e) {
      setRows([]);
      add(`${u}: ${e instanceof RouteError ? e.message : String(e)}`, 'err');
    }
  }

  return (
    <div className='page'>
      <p className='hint'>
        Mẫu <code>{TEMPLATE}</code>, bảng kiểu có <code>FBID</code>, <code>Int</code> có mặc định, <code>FBIDVector</code>,{' '}
        <code>IntSet</code>, <code>Bool</code>, <code>Enum</code>. Chọn một URL mẫu hoặc gõ URL rồi bấm Đọc.
      </p>
      <div className='toolbar'>
        {PRESETS.map((p, i) => (
          <button key={p} className={'btn' + (p === url ? ' active' : '')} onClick={() => parse(p)}>
            URL {i + 1}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <input style={{ flex: 1, minWidth: 260 }} value={url} onChange={(e) => setUrl(e.target.value)} aria-label='URL' />
        <button className='btn primary' onClick={() => parse(url)}>Đọc</button>
        <button className='btn' onClick={clear}>Xoá nhật ký</button>
      </div>
      <div className='stats'>
        <Stat label='Giá trị t thô' value={rawT ?? '-'} />
        <Stat label='Kiểm Int kiểu gốc' value={rawT == null ? '-' : isIntLegacy(rawT) ? 'lọt' : 'chặn'} />
        <Stat label='Kiểm Int có neo' value={rawT == null ? '-' : isInt(rawT) ? 'lọt' : 'chặn'} />
      </div>
      <div className='card'>
        {rows.length === 0 ? (
          <div className='muted'>Chưa có kết quả.</div>
        ) : (
          rows.map((r) => (
            <div key={r.name}>
              <b>{r.name}</b> <span className='muted'>({r.type})</span>: {r.value}
            </div>
          ))
        )}
      </div>
      <Log lines={lines} />
    </div>
  );
}
