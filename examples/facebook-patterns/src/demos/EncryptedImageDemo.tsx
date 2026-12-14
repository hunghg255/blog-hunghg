import { useEffect, useRef, useState } from 'react';
import { bytesToHex, encryptForCdn, extractKey, loadEncryptedImage, randomKeyHex, splitPayload, type LoadResult } from '../lib/encryptedImage';
import { Stat } from './shared';

/** Vẽ một ảnh nhỏ bằng canvas để có byte PNG thật. */
async function makePng(label: string): Promise<Uint8Array<ArrayBuffer>> {
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 120;
  const g = c.getContext('2d');
  if (!g) throw new Error('Trình duyệt không có canvas 2D');
  const grad = g.createLinearGradient(0, 0, 240, 120);
  grad.addColorStop(0, '#1877f2');
  grad.addColorStop(1, '#34d399');
  g.fillStyle = grad;
  g.fillRect(0, 0, 240, 120);
  g.fillStyle = '#fff';
  g.font = 'bold 22px sans-serif';
  g.fillText(label, 16, 66);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Không xuất được PNG');
  return new Uint8Array(await blob.arrayBuffer());
}

export default function EncryptedImageDemo() {
  const cdn = useRef(new Map<string, ArrayBuffer>());
  const [key, setKey] = useState('');
  const [url, setUrl] = useState('');
  const [result, setResult] = useState<LoadResult | null>(null);
  const [requests, setRequests] = useState<string[]>([]);
  const [layout, setLayout] = useState<{ header: string; iv: string; body: number } | null>(null);

  const upload = async () => {
    const k = randomKeyHex();
    const png = await makePng('Ảnh riêng tư ' + new Date().toLocaleTimeString('vi-VN', { hour12: false }));
    const enc = await encryptForCdn(png, k);
    const path = `/cdn/img-${Math.random().toString(36).slice(2, 8)}.png`;
    cdn.current.set(path, enc);
    const p = splitPayload(enc);
    setLayout({ header: bytesToHex(p.header), iv: bytesToHex(p.iv), body: p.ciphertext.byteLength });
    setKey(k);
    setUrl(`${path}?oh=00_demo&ek=${k}`);
    setResult(null);
  };

  useEffect(() => {
    void upload();
  }, []);

  const load = async (u: string, tamper = false) => {
    if (result?.ok && result.src.startsWith('blob:')) URL.revokeObjectURL(result.src);
    const r = await loadEncryptedImage(u, {
      fetchImpl: async (requested) => {
        setRequests((prev) => [requested, ...prev].slice(0, 6));
        const buf = cdn.current.get(new URL(requested, location.href).pathname);
        if (!buf) return new Response('not found', { status: 404 });
        const copy = new Uint8Array(buf.slice(0));
        if (tamper) copy[copy.length - 5] ^= 1;
        return new Response(copy, { headers: { 'content-type': 'image/png' } });
      },
    });
    setResult(r);
  };

  const wrongKey = () => load(url.replace(/ek=[0-9a-f]+/, 'ek=' + randomKeyHex()));
  const parts = url ? extractKey(url) : null;

  return (
    <div className='page'>
      <p className='hint'>
        Ảnh trên "CDN" giả được mã hoá AES-GCM. Khoá nằm trong URL ở tham số <code>ek</code>. Trình duyệt bỏ khoá ra trước khi gửi yêu cầu, tải về byte đã mã hoá, rồi tự giải mã.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => void upload()}>
          Tạo ảnh mới
        </button>
        <button className='btn primary' onClick={() => void load(url)} disabled={!url}>
          Tải và giải mã
        </button>
        <button className='btn' onClick={() => void wrongKey()} disabled={!url}>
          Dùng sai khoá
        </button>
        <button className='btn' onClick={() => void load(url, true)} disabled={!url}>
          Sửa 1 byte trên đường truyền
        </button>
      </div>
      <div className='stats'>
        <Stat label='URL trong HTML' value={<code style={{ wordBreak: 'break-all' }}>{url || '…'}</code>} />
        <Stat label='URL gửi lên CDN' value={<code>{parts?.url ?? '…'}</code>} />
      </div>
      {layout && (
        <div className='stats'>
          <Stat label='2 byte đầu (bỏ qua)' value={layout.header} />
          <Stat label='IV 12 byte' value={<code>{layout.iv}</code>} />
          <Stat label='Phần mã hoá + tag 16 byte' value={`${layout.body} byte`} />
          <Stat label='Khoá 128 bit' value={<code>{key.slice(0, 8)}…</code>} />
        </div>
      )}
      <div className='split'>
        <div className='card'>{result?.ok ? <img src={result.src} alt='Ảnh đã giải mã' style={{ maxWidth: '100%' }} /> : <span className='muted'>Chưa có ảnh</span>}</div>
        <div className='log'>
          {result && (
            <div className={result.ok ? 'ok' : 'err'}>{result.ok ? `Giải mã xong ${result.bytes} byte, kiểu ${result.type}` : `Lỗi: ${result.error}`}</div>
          )}
          {requests.map((r, i) => (
            <div key={i} className='muted'>
              GET {r}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
