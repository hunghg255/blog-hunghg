import { useState } from 'react';
import { prepareRequest, UnsafeRequestError, type Method } from '../lib/tokenRequest';

const policy = {
  firstParty: ['example.com'],
  never: ['cdn.example.com', 'usercontent.example.com'],
  postParam: 'csrf',
  getParam: 'csrf_ro',
  checksumParam: 'ck',
  checksumVersion: '2',
};
const tokens = { post: () => 'Az9-postToken', get: () => 'Qx1-readToken' };
const base = 'https://www.example.com/feed';

const presets: Array<[string, Method, string]> = [
  ['POST trang nhà', 'POST', '/api/like?id=7'],
  ['GET trang nhà', 'GET', '/api/feed?cursor=abc'],
  ['GET miền con api', 'GET', 'https://api.example.com/v1/me'],
  ['CDN', 'GET', 'https://cdn.example.com/app.js'],
  ['Miền chứa file người dùng', 'POST', 'https://usercontent.example.com/upload'],
  ['Miền nhái', 'POST', 'https://example.com.evil.test/steal'],
  ['Đi ngược thư mục', 'GET', '/api/../admin/delete'],
];

export default function TokenRequestDemo() {
  const [method, setMethod] = useState<Method>('POST');
  const [url, setUrl] = useState('/api/like?id=7');
  const [contentType, setContentType] = useState(false);

  let out: ReturnType<typeof prepareRequest> | null = null;
  let error = '';
  try {
    out = prepareRequest(method, url, base, { action: 'like' }, tokens, policy, contentType ? { 'content-type': 'application/json' } : {});
  } catch (e) {
    error = e instanceof UnsafeRequestError ? e.message : `URL không hợp lệ: ${String(e)}`;
  }

  return (
    <div className='page'>
      <p className='hint'>
        Trang đang ở <code>{base}</code>. Token POST đi trong thân, token đọc đi trong query, chỉ cho miền <code>example.com</code> và miền con, trừ CDN
        và miền chứa file người dùng.
      </p>
      <div className='toolbar'>
        {presets.map(([label, m, u]) => (
          <button
            key={label}
            className={`btn ${m === method && u === url ? 'primary' : ''}`}
            onClick={() => {
              setMethod(m);
              setUrl(u);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <select value={method} onChange={(e) => setMethod(e.target.value as Method)}>
          <option>POST</option>
          <option>GET</option>
        </select>
        <input value={url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
        <label className='switch'>
          <input type='checkbox' checked={contentType} onChange={(e) => setContentType(e.target.checked)} />
          tự đặt content-type (chữ thường)
        </label>
      </div>
      <div className='card'>
        {error ? (
          <span className='badge err'>{error}</span>
        ) : (
          out && (
            <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
              <div>
                <span className={`badge ${out.attached ? 'ok' : 'warn'}`}>{out.attached ? `gắn token ${out.attached}` : 'không gắn token'}</span>
              </div>
              <code style={{ wordBreak: 'break-all' }}>
                {out.method} {out.url}
              </code>
              {out.body != null && <code style={{ wordBreak: 'break-all' }}>thân: {out.body}</code>}
              <code>header: {JSON.stringify(out.headers)}</code>
            </div>
          )
        )}
      </div>
      <p className='hint'>
        Thử gõ <code>/a/../b</code>: <code>new URL()</code> sẽ chuẩn hoá thành <code>/b</code> nên phải kiểm trên chuỗi gốc trước khi phân tích.
      </p>
    </div>
  );
}
