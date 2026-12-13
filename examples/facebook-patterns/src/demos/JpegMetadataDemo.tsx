import { useMemo, useState } from 'react';
import { buildFakeJpeg, mayBeSpherical, readJpegMetadata, type JpegMetadata } from '../lib/jpegMetadata';
import { Stat } from './shared';

const PRESETS = {
  theta: { label: 'Camera 360, 6000×3000, có Make/Model', opts: { width: 6000, height: 3000, make: 'RICOH', model: 'THETA S', comment: 'hello' } },
  gpano: { label: 'Ảnh nhỏ nhưng XMP có GPano', opts: { width: 1600, height: 800, xmp: '<rdf:Description GPano:ProjectionType="equirectangular"/>' } },
  phone: { label: 'Ảnh điện thoại 4032×3024', opts: { width: 4032, height: 3024, make: 'Apple', model: 'iPhone' } },
  wideNoCam: { label: 'Ảnh ghép rộng 8000×2000, không EXIF máy', opts: { width: 8000, height: 2000, make: 'Editor' } },
} as const;

type Key = keyof typeof PRESETS;

const VERDICT: Record<string, string> = {
  'gpano-in-xmp': 'XMP có "GPano:", gửi lên máy chủ kiểm tra',
  'shape-and-camera': 'Đủ lớn, tỉ lệ ≥ 2:1, có Make và Model: gửi lên kiểm tra',
  'no-metadata': 'Không có EXIF lẫn XMP: bỏ qua',
  'no-size': 'Không đọc được kích thước: bỏ qua',
  'too-small': 'Cạnh dài < 2048px: bỏ qua',
  'not-wide': 'Tỉ lệ dưới 2:1: bỏ qua',
  'no-camera': 'Không XMP, EXIF thiếu Make hoặc Model: bỏ qua',
};

function hex(bytes: Uint8Array, from: number, n: number) {
  return Array.from(bytes.subarray(from, from + n), (b) => b.toString(16).padStart(2, '0')).join(' ');
}

export default function JpegMetadataDemo() {
  const [key, setKey] = useState<Key>('theta');
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const bytes = useMemo(() => file?.bytes ?? buildFakeJpeg(PRESETS[key].opts), [file, key]);
  const meta: JpegMetadata = useMemo(() => readJpegMetadata(bytes), [bytes]);
  const verdict = mayBeSpherical(meta);

  return (
    <div className='page'>
      <p className='hint'>
        Bộ đọc nhảy từ marker này sang marker khác theo độ dài trong header, lấy kích thước ở SOF, EXIF và XMP ở APP1, rồi dừng ở SOS. Không giải nén ảnh,
        nên ảnh 20MB cũng chỉ đọc vài KB đầu. Chọn một ảnh mẫu (chỉ có phần header) hoặc chọn một file JPEG thật của bạn; file không rời trình duyệt.
      </p>
      <div className='toolbar'>
        {(Object.keys(PRESETS) as Key[]).map((k) => (
          <button
            key={k}
            className={`btn ${!file && key === k ? 'primary' : ''}`}
            onClick={() => {
              setFile(null);
              setKey(k);
            }}
          >
            {PRESETS[k].label}
          </button>
        ))}
        <label className='btn'>
          File của bạn…
          <input
            type='file'
            accept='image/jpeg'
            style={{ display: 'none' }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              // 256KB đầu là quá đủ cho header của hầu hết ảnh
              const buf = await f.slice(0, 256 * 1024).arrayBuffer();
              setFile({ name: f.name, bytes: new Uint8Array(buf) });
            }}
          />
        </label>
      </div>
      <div className='stats'>
        <Stat label='Kích thước' value={meta.size ? `${meta.size.width}×${meta.size.height}` : '—'} />
        <Stat label='EXIF' value={meta.exif ? `${meta.exif.Make ?? '?'} / ${meta.exif.Model ?? '?'}` : 'không'} />
        <Stat label='XMP' value={meta.xmp ? `${meta.xmp.length} ký tự` : 'không'} />
        <Stat label='Dừng ở' value={meta.stoppedAt} />
      </div>
      <div className={`card ${verdict.check ? 'ok' : 'muted'}`} style={{ marginBottom: 8 }}>
        {file ? <b>{file.name}: </b> : null}
        {VERDICT[verdict.reason]}
      </div>
      <div className='card' style={{ fontFamily: 'monospace', fontSize: 12 }}>
        {meta.segments.map((s) => (
          <div key={s.offset}>
            <span className='badge'>{s.name}</span> @{s.offset} {s.length ? `dài ${s.length}` : '(không có độ dài)'}{' '}
            <span className='muted'>{hex(bytes, s.offset, Math.min(10, 2 + (s.length || 0)))}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
