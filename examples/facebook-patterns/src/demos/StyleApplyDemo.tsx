import { useState } from 'react';
import { applyLikeOriginal, applyStyles, checkStyleValue, parseCssText } from '../lib/styleApply';

const START = 'border-radius:8px;border-collapse:collapse;margin-top:4px;color:#d93025;background:url("a;b.png") no-repeat;';

/** Như code gọi thật: giá trị trông như số thì truyền vào dưới dạng số. */
function parseInput(text: string): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const line of text.split('\n')) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const v = line.slice(i + 1).trim();
    out[line.slice(0, i).trim()] = v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v;
  }
  return out;
}

export default function StyleApplyDemo() {
  const [css, setCss] = useState(START);
  const [input, setInput] = useState('border: 1px solid #ccc\nmarginTop: 8\nopacity: 0');
  const styles = parseInput(input);
  const a = applyLikeOriginal(css, styles);
  const b = applyStyles(css, styles);
  const warnings = Object.entries(styles)
    .map(([k, v]) => checkStyleValue(k, v))
    .filter(Boolean);

  return (
    <div className='page'>
      <p className='hint'>
        Ghi nhiều style một lần bằng cách đọc <code>cssText</code> hiện có, xoá các thuộc tính bị đè rồi ghi lại cả chuỗi. Bản gốc xoá theo tiền tố, nên đặt <code>border</code> cũng
        xoá <code>border-radius</code> và <code>border-collapse</code>. Bản viết lại dùng bảng thuộc tính viết tắt. Giá trị số <code>0</code> cũng bị bản gốc bỏ khi ghi lại. Chú ý giá trị
        có <code>;</code> trong dấu ngoặc kép vẫn được giữ nguyên.
      </p>
      <div className='split'>
        <div className='card'>
          <b>cssText hiện có</b>
          <textarea value={css} onChange={(e) => setCss(e.target.value)} rows={4} style={{ width: '100%', fontFamily: 'monospace' }} />
          <b>Style cần ghi (mỗi dòng một cặp, tên camelCase được, giá trị trông như số được truyền dạng số)</b>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={4} style={{ width: '100%', fontFamily: 'monospace' }} />
          <p className='muted'>Đọc được {Object.keys(parseCssText(css)).length} khai báo.</p>
          {warnings.map((w) => (
            <div key={w} className='warn'>
              {w}
            </div>
          ))}
        </div>
        <div className='card'>
          <b>Như bản gốc (xoá theo tiền tố)</b>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{a.cssText}</pre>
          <p className={a.removed.length ? 'err' : 'muted'}>Bị xoá thêm: {a.removed.join(', ') || 'không'}</p>
          <b>Bản viết lại (bảng viết tắt)</b>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{b.cssText}</pre>
          <p className='muted'>Bị xoá thêm: {b.removed.join(', ') || 'không'}</p>
          <div style={{ padding: 12, ...Object.fromEntries(Object.entries(parseCssText(b.cssText)).map(([k, v]) => [k.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase()), v])) }}>
            Ô xem trước theo bản viết lại
          </div>
        </div>
      </div>
    </div>
  );
}
