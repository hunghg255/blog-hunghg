import { useState } from 'react';
import { checkEmail, isInteger, isValidUrl, legacy } from '../lib/commerceStrings';

type Kind = 'url' | 'email' | 'int';

const PRESETS: Record<Kind, string[]> = {
  url: ['https://shop.vn/ao-thun', 'https://shop.vn/t%C3%BAi-x%C3%A1ch', 'https://cửahàng.vn/sp', 'HTTPS://shop.vn', 'https://a..b.com/x', 'https://-x.com', 'http://localhost:5173'],
  email: ['lan@shop.vn', ' lan@shop.vn ', 'lan@cửahàng.vn', 'nguyễn@shop.vn', 'lan@-x.com', 'lan..tran@shop.vn', 'a@b.c'],
  int: ['42', '007', '-5', '12345678901234567890', '1e3'],
};

const inputStyle = {
  flex: 1,
  minWidth: 200,
  background: 'var(--surface-2)',
  color: 'var(--text)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  padding: 8,
  font: '14px/1.5 ui-monospace, monospace',
};

function judge(kind: Kind, s: string): { old: boolean; fresh: boolean; note: string } {
  if (kind === 'url') return { old: legacy.isValidUrl(s), fresh: isValidUrl(s), note: '' };
  if (kind === 'email') {
    const c = checkEmail(s);
    return { old: legacy.isValidEmail(s), fresh: c.ok, note: c.ok ? `lưu thành ${c.normalized}` : (c.reason ?? '') };
  }
  return { old: legacy.isInteger(s), fresh: isInteger(s), note: '' };
}

export default function CommerceStringsDemo() {
  const [kind, setKind] = useState<Kind>('url');
  const [value, setValue] = useState(PRESETS.url[1]);
  const mine = judge(kind, value);

  return (
    <div className='page'>
      <p className='hint'>
        Form tạo sản phẩm kiểm link, email liên hệ và số lượng. Bản gốc dùng regex nên từ chối link đã mã hoá phần trăm và tên miền tiếng Việt, nhưng lại
        nhận vài thứ sai. Bản mới đưa URL qua trình phân tích của trình duyệt, kiểm từng nhãn tên miền và trả dạng email nên lưu.
      </p>
      <div className='toolbar'>
        {(['url', 'email', 'int'] as Kind[]).map((k) => (
          <button
            key={k}
            className={`btn${k === kind ? ' active' : ''}`}
            onClick={() => {
              setKind(k);
              setValue(PRESETS[k][0]);
            }}
          >
            {k === 'url' ? 'Link sản phẩm' : k === 'email' ? 'Email liên hệ' : 'Số lượng'}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <input aria-label='Giá trị cần kiểm' style={inputStyle} value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      <div className='log'>
        <div className={mine.old ? 'warn' : 'err'}>Bản gốc: {mine.old ? 'hợp lệ' : 'không hợp lệ'}</div>
        <div className={mine.fresh ? 'ok' : 'err'}>
          Bản mới: {mine.fresh ? 'hợp lệ' : 'không hợp lệ'}
          {mine.note && `, ${mine.note}`}
        </div>
      </div>
      <div className='log'>
        {PRESETS[kind].map((p) => {
          const r = judge(kind, p);
          return (
            <div key={p} className={r.old === r.fresh ? 'muted' : 'warn'}>
              <button className='btn' onClick={() => setValue(p)}>
                Thử
              </button>{' '}
              "{p}" → gốc {r.old ? 'nhận' : 'từ chối'}, mới {r.fresh ? 'nhận' : 'từ chối'}
            </div>
          );
        })}
      </div>
    </div>
  );
}
