import { useMemo, useState } from 'react';
import { checkUri, isSafeRedirect, parseRfc3986, REASON_TEXT } from '../lib/safeUri';
import './SafeUriDemo.css';

const SAMPLES = [
  'https://www.facebook.com/groups/123?ref=share',
  '/messages/t/42',
  'javascript:alert(document.cookie)',
  'https://www.facebook.com@evil.example/login',
  '//evil.example/login',
  '/\t/evil.example',
  '/\\evil.example',
  'https://evil.example／x.facebook.com',
  'https://www.facebook.com\\@evil.example',
  '?next=https://evil.example',
  'https://example.com?q=%E0%A4%A',
  'mailto:hi@example.com',
];

const BASE = 'https://www.facebook.com/home';

function browserView(input: string): string {
  try {
    const u = new URL(input, BASE);
    if (u.protocol === 'javascript:') return 'chạy mã JavaScript';
    return u.host ? `${u.protocol}//${u.host}${u.pathname}` : u.href;
  } catch {
    return 'URL hỏng';
  }
}

const show = (s: string) => s.replace(/\t/g, '\\t').replace(/\n/g, '\\n');

export default function SafeUriDemo() {
  const [input, setInput] = useState(SAMPLES[3]);
  const [hosts, setHosts] = useState('facebook.com');
  const result = useMemo(() => checkUri(input), [input]);
  const parts = useMemo(() => parseRfc3986(input.trim()), [input]);
  const allowed = hosts
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  return (
    <div className='page sud-demo'>
      <h1>Đọc URL theo kiểu nghi ngờ trước</h1>
      <p className='hint'>
        Chọn một mẫu hoặc tự gõ. Cột "trình duyệt hiểu là" dùng <code>new URL()</code> với trang gốc {BASE}, để thấy những chuỗi trông vô hại nhưng
        dẫn sang host khác.
      </p>
      <label className='sud-input'>
        URL <input value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
      </label>
      <div className={`sud-verdict ${result.ok ? 'ok' : 'bad'}`}>
        {result.ok ? 'Nhận' : `Từ chối: ${REASON_TEXT[result.reason]}`}
        <span>Trình duyệt hiểu là: {browserView(input)}</span>
      </div>
      {parts && (
        <dl className='sud-parts'>
          {(['scheme', 'userinfo', 'host', 'port', 'path', 'query', 'fragment'] as const).map((k) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{parts[k] === null || parts[k] === '' ? '—' : show(String(parts[k]))}</dd>
            </div>
          ))}
        </dl>
      )}
      <label className='sud-input'>
        Host được phép cho ?next= <input value={hosts} onChange={(e) => setHosts(e.target.value)} />
      </label>
      <table className='sud-table'>
        <thead>
          <tr>
            <th>Mẫu</th>
            <th>Kiểm tra</th>
            <th>Trình duyệt hiểu là</th>
            <th>Dùng làm ?next=</th>
          </tr>
        </thead>
        <tbody>
          {SAMPLES.map((s) => {
            const r = checkUri(s);
            return (
              <tr key={s} onClick={() => setInput(s)} className={s === input ? 'active' : ''}>
                <td>
                  <code>{show(s)}</code>
                </td>
                <td className={r.ok ? 'ok' : 'bad'}>{r.ok ? 'nhận' : r.reason}</td>
                <td>{browserView(s)}</td>
                <td className={isSafeRedirect(s, allowed) ? 'ok' : 'bad'}>{isSafeRedirect(s, allowed) ? 'được' : 'không'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
