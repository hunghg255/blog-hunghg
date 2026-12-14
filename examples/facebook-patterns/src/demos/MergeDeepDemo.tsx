import { useState } from 'react';
import { mergeDeepInto, type ArrayStrategy } from '../lib/mergeDeep';
import { Stat } from './shared';

const TARGET = { theme: { color: 'xanh', size: 14 }, tabs: ['Bảng tin', 'Video', 'Nhóm'], updated: '2026-01-01' };
const SOURCES: Record<string, string> = {
  'Đổi cỡ chữ': '{"theme":{"size":16}}',
  'Mảng tab mới': '{"tabs":["Reels"]}',
  'Ghi null': '{"theme":{"color":null},"updated":null}',
  'Khoá __proto__': '{"__proto__":{"isAdmin":true},"theme":{"size":18}}',
};

export default function MergeDeepDemo() {
  const [strategy, setStrategy] = useState<ArrayStrategy | undefined>(undefined);
  const [legacy, setLegacy] = useState(false);
  const [src, setSrc] = useState(SOURCES['Đổi cỡ chữ']);
  let out: Record<string, unknown> | null = null;
  let err = '';
  try {
    const t = structuredClone(TARGET) as Record<string, unknown>;
    mergeDeepInto(t, JSON.parse(src), strategy, { legacyProtoKeys: legacy });
    out = t;
  } catch (e) {
    err = (e as Error).message;
  }
  const hidden = out ? (out as { isAdmin?: unknown }).isAdmin : undefined;
  return (
    <div className='page'>
      <p className='hint'>Gộp object bên phải vào cấu hình gốc. Chọn chiến lược cho mảng; không chọn thì gộp hai mảng sẽ báo lỗi.</p>
      <div className='toolbar'>
        {Object.entries(SOURCES).map(([k, v]) => (
          <button key={k} className={'btn' + (src === v ? ' active' : '')} onClick={() => setSrc(v)}>
            {k}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {([undefined, 'IndexByIndex', 'Clobber', 'Concat'] as const).map((s) => (
          <button key={s ?? 'none'} className={'btn' + (s === strategy ? ' active' : '')} onClick={() => setStrategy(s)}>
            {s ?? 'Không chọn'}
          </button>
        ))}
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <pre className='card' style={{ flex: '1 1 220px', fontSize: 12, margin: 0 }}>
          {JSON.stringify(TARGET, null, 1)}
        </pre>
        <textarea className='card' style={{ flex: '1 1 220px', fontSize: 12, fontFamily: 'monospace' }} rows={6} value={src} onChange={(e) => setSrc(e.target.value)} />
        <pre className='card' style={{ flex: '1 1 220px', fontSize: 12, margin: 0, whiteSpace: 'pre-wrap' }}>
          {err ? 'Lỗi: ' + err : JSON.stringify(out, null, 1)}
        </pre>
      </div>
      <div className='stats'>
        <Stat label='Khoá thấy được' value={out ? Object.keys(out).length : '–'} />
        <Stat label='Đọc kết quả.isAdmin' value={String(hidden)} />
      </div>
    </div>
  );
}
