import { useRef, useState } from 'react';
import {
  KEY_SYSTEMS,
  buildConfig,
  buildLicenseRequest,
  bytesToBase64,
  bytesToBase64Url,
  base64ToBytes,
  clearKeyLicense,
  keyIdsInitData,
  parseLicenseResponse,
  probeKeySystems,
  type ProbeResult,
} from '../lib/emeLicense';
import { Log, useLog } from './shared';
import './EmeLicenseDemo.css';

// Khoá và key ID tự đặt cho demo (16 byte mỗi cái).
const KID = bytesToBase64Url(new Uint8Array([0xa1, 0x5e, 0x07, 0x3c, 0x42, 0x9b, 0x11, 0xd0, 0x8e, 0x26, 0x5f, 0x70, 0xc4, 0x19, 0xe3, 0x02]));

const toBytes = (b: BufferSource) => (b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
const KEY = bytesToBase64Url(new Uint8Array([0x3f, 0x29, 0x8b, 0x5c, 0x11, 0xa0, 0x7e, 0x42, 0x95, 0x0d, 0xc3, 0x6f, 0x24, 0xb8, 0x91, 0x5a]));

type ServerMode = 'ok' | 'error' | 'missing-key';

export default function EmeLicenseDemo() {
  const { lines, add, clear } = useLog(40);
  const [robustness, setRobustness] = useState('');
  const [results, setResults] = useState<ProbeResult[] | null>(null);
  const [probing, setProbing] = useState(false);
  const [mode, setMode] = useState<ServerMode>('ok');
  const [statuses, setStatuses] = useState<[string, string][]>([]);
  const busy = useRef(false);

  const hasEme = typeof navigator !== 'undefined' && typeof navigator.requestMediaKeySystemAccess === 'function';

  async function probe() {
    if (!hasEme) return;
    setProbing(true);
    const res = await probeKeySystems(
      (ks, cfg) => navigator.requestMediaKeySystemAccess(ks, cfg),
      KEY_SYSTEMS.map((k) => k.id),
      buildConfig({ videoRobustness: robustness, audioRobustness: robustness ? 'SW_SECURE_CRYPTO' : '' }),
    );
    setResults(res);
    setProbing(false);
  }

  /** Server license giả: nhận body base64 như provider gốc gửi, trả JSON {data:[{license}]}. */
  function fakeLicenseServer(body: string): Uint8Array {
    const msg = base64ToBytes(body);
    if (mode === 'error') return new TextEncoder().encode(JSON.stringify({ data: [{ error: { message: 'Không có quyền xem video này' } }] }));
    const keys = mode === 'missing-key' ? {} : { [KID]: KEY };
    const license = clearKeyLicense(msg, keys);
    return new TextEncoder().encode(JSON.stringify({ data: [{ license: bytesToBase64(license) }] }));
  }

  async function runClearKey() {
    if (!hasEme || busy.current) return;
    busy.current = true;
    setStatuses([]);
    let session: MediaKeySession | null = null;
    try {
      const access = await navigator.requestMediaKeySystemAccess('org.w3.clearkey', buildConfig({ initDataTypes: ['keyids'] }));
      add('requestMediaKeySystemAccess(org.w3.clearkey) ok', 'ok');
      const mediaKeys = await access.createMediaKeys();
      session = mediaKeys.createSession('temporary');
      const s = session;
      s.addEventListener('keystatuseschange', () => {
        const list: [string, string][] = [];
        s.keyStatuses.forEach((status, kid) => list.push([bytesToBase64Url(toBytes(kid)), status]));
        setStatuses(list);
        add(`keystatuseschange: ${list.map(([k, v]) => `${k.slice(0, 8)}…=${v}`).join(', ') || '(trống)'}`, list.some(([, v]) => v === 'usable') ? 'ok' : 'warn');
      });
      const done = new Promise<void>((resolve) => {
        s.addEventListener('message', async (e) => {
          const text = new TextDecoder().decode(e.message);
          add(`CDM gửi thông điệp ${e.messageType}: ${text}`);
          const req = buildLicenseRequest(e.message, { url: '/video/drm/getlicense?video_id=42' });
          add(`POST ${req.url}  Content-Type: ${req.headers['Content-Type']}  body: ${req.body.slice(0, 48)}…`, 'muted');
          const resp = fakeLicenseServer(req.body);
          add(`server trả: ${new TextDecoder().decode(resp).slice(0, 90)}…`, 'muted');
          const lic = parseLicenseResponse(resp);
          if (!lic) {
            add('không có license (server báo lỗi), không gọi update()', 'warn');
            resolve();
            return;
          }
          try {
            await s.update(lic);
            add('session.update(license) xong', 'ok');
          } catch (err) {
            add(`update() lỗi: ${(err as Error).name} ${(err as Error).message}`, 'err');
          }
          resolve();
        });
      });
      await s.generateRequest('keyids', keyIdsInitData([KID]));
      await Promise.race([done, new Promise((r) => setTimeout(r, 3000))]);
    } catch (e) {
      add(`${(e as Error).name}: ${(e as Error).message}`, 'err');
    } finally {
      await session?.close().catch(() => {});
      busy.current = false;
    }
  }

  return (
    <div className='page eme-demo'>
      <h1>EME: hỏi key system và xin license</h1>
      {!hasEme && <p className='eme-warn'>Trình duyệt này không có navigator.requestMediaKeySystemAccess (hoặc trang không chạy trên HTTPS).</p>}

      <section className='card'>
        <h2>1. Trình duyệt hỗ trợ key system nào?</h2>
        <div className='toolbar'>
          <label>
            robustness video{' '}
            <select value={robustness} onChange={(e) => setRobustness(e.target.value)}>
              <option value=''>'' (không nêu, như Facebook)</option>
              <option value='SW_SECURE_CRYPTO'>SW_SECURE_CRYPTO</option>
              <option value='SW_SECURE_DECODE'>SW_SECURE_DECODE</option>
              <option value='HW_SECURE_ALL'>HW_SECURE_ALL</option>
            </select>
          </label>
          <button className='btn primary' onClick={probe} disabled={!hasEme || probing}>
            {probing ? 'Đang hỏi…' : 'Kiểm tra'}
          </button>
        </div>
        <p className='hint'>Giá trị robustness là chuỗi riêng của từng key system (ví dụ trên là của Widevine); key system khác có thể từ chối.</p>
        {results && (
          <table className='eme-table'>
            <thead>
              <tr>
                <th>Key system</th>
                <th>Kết quả</th>
                <th>SystemID trong pssh</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => {
                const info = KEY_SYSTEMS.find((k) => k.id === r.keySystem)!;
                return (
                  <tr key={r.keySystem}>
                    <td>
                      <b>{info.name}</b>
                      <br />
                      <code>{r.keySystem}</code>
                    </td>
                    <td className={r.supported ? 'ok' : 'bad'}>
                      {r.supported
                        ? `có (session: ${r.accepted?.sessionTypes?.join(', ') ?? '?'}; robustness: ${JSON.stringify(r.accepted?.videoCapabilities?.[0]?.robustness ?? '')})`
                        : r.error}
                    </td>
                    <td>
                      <code>{info.psshSystemId}</code>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className='card'>
        <h2>2. Một vòng xin license thật với ClearKey</h2>
        <p className='hint'>
          CDM thật của trình duyệt tạo thông điệp, ta gói nó như provider của Facebook (base64, gửi kèm cookie), một server giả trong trang trả license, rồi gọi
          session.update(). Không cần file video; trạng thái khoá cho biết license có dùng được không.
        </p>
        <div className='toolbar'>
          <label>
            server{' '}
            <select value={mode} onChange={(e) => setMode(e.target.value as ServerMode)}>
              <option value='ok'>trả đúng khoá</option>
              <option value='missing-key'>trả license không có khoá</option>
              <option value='error'>báo lỗi trong JSON</option>
            </select>
          </label>
          <button className='btn primary' onClick={runClearKey} disabled={!hasEme}>
            Chạy ClearKey
          </button>
        </div>
        <div className='eme-keys'>
          {statuses.length === 0 ? (
            <span className='muted'>Chưa có trạng thái khoá.</span>
          ) : (
            statuses.map(([k, v]) => (
              <span key={k} className={v === 'usable' ? 'ok' : 'bad'}>
                {k.slice(0, 10)}… {v}
              </span>
            ))
          )}
        </div>
      </section>

      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
