import { useEffect, useRef, useState } from 'react';
import { fitRect, fromVideoElement, generateThumbnails, simulateSharedCanvasBug, type FitMode, type FrameSource, type Thumbnail } from '../lib/videoThumbnails';
import { Stat } from './shared';
import './VideoThumbnailsDemo.css';

const W = 640;
const H = 360;
const DURATION = 20;

/** Video giả vẽ bằng canvas: mở đầu đen dần sáng, giữa có nhiều chi tiết, cuối là màn kết tối. */
function drawScene(ctx: CanvasRenderingContext2D, t: number) {
  const fadeIn = Math.min(1, t / 3);
  const fadeOut = t > 16 ? Math.max(0, 1 - (t - 16) / 3) : 1;
  const light = fadeIn * fadeOut;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (light <= 0.02) return;
  ctx.globalAlpha = light;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, `hsl(${(t * 30) % 360} 70% 45%)`);
  g.addColorStop(1, `hsl(${(t * 30 + 120) % 360} 70% 25%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // nhiều chi tiết ở khoảng giữa: JPEG to hơn
  const detail = Math.round(10 + 50 * Math.sin((t / DURATION) * Math.PI));
  for (let i = 0; i < detail; i++) {
    const x = (Math.sin(i * 12.9898 + t) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233 + t * 0.7) * 12345.678) % 1;
    ctx.fillStyle = `hsl(${(i * 37 + t * 20) % 360} 80% ${40 + (i % 5) * 8}%)`;
    ctx.beginPath();
    ctx.arc(Math.abs(x) * W, Math.abs(y) * H, 6 + (i % 7) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText(`${t.toFixed(1)}s`, 24, 72);
  ctx.globalAlpha = 1;
}

function syntheticSource(): FrameSource {
  let time = 0;
  const off = document.createElement('canvas');
  off.width = W;
  off.height = H;
  const octx = off.getContext('2d')!;
  return {
    duration: DURATION,
    width: W,
    height: H,
    async seek(t) {
      time = t;
      await new Promise((r) => setTimeout(r, 30));
    },
    draw(ctx, dest, crop) {
      drawScene(octx, time);
      if (crop) ctx.drawImage(off, crop.x, crop.y, crop.w, crop.h, dest.x, dest.y, dest.w, dest.h);
      else ctx.drawImage(off, dest.x, dest.y, dest.w, dest.h);
    },
  };
}

export default function VideoThumbnailsDemo() {
  const [count, setCount] = useState(5);
  const [mode, setMode] = useState<FitMode>('cover');
  const [box, setBox] = useState<'16:9' | '1:1' | '9:16'>('1:1');
  const [legacy, setLegacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Thumbnail[]>([]);
  const [selected, setSelected] = useState<Thumbnail | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => () => void (urlRef.current && URL.revokeObjectURL(urlRef.current)), []);

  const [bw, bh] = box === '16:9' ? [192, 108] : box === '1:1' ? [144, 144] : [108, 192];

  async function run(src: FrameSource) {
    setBusy(true);
    setError(null);
    try {
      const res = await generateThumbnails(src, { count, width: bw, height: bh, mode });
      setThumbs(res.thumbnails);
      setSelected(res.selected);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onFile(file: File | undefined) {
    const v = videoRef.current;
    if (!file || !v) return;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = URL.createObjectURL(file);
    setFileName(file.name);
    v.src = urlRef.current;
    v.onloadedmetadata = () => run(fromVideoElement(v));
  }

  const bug = legacy && thumbs.length ? simulateSharedCanvasBug(thumbs.map((t) => t.score)) : null;
  const shown = (i: number) => (bug ? thumbs[bug.imageOf[i]] : thumbs[i]);
  const pick = bug ? bug.selected : selected?.index ?? -1;
  const fit = fitRect(bw, bh, fileName && videoRef.current?.videoWidth ? videoRef.current.videoWidth : W, fileName && videoRef.current?.videoHeight ? videoRef.current.videoHeight : H, mode);

  return (
    <div className='page vt-demo'>
      <h1>Ảnh thu nhỏ từ video, chọn khung đẹp nhất</h1>
      <p className='hint'>
        Tua tới {count} mốc đều nhau, chờ <code>seeked</code>, vẽ khung lên canvas, mã hoá JPEG. Khung có data URL dài nhất được chọn: màn đen nén rất nhỏ, khung nhiều chi tiết nén to.
      </p>
      <div className='toolbar'>
        <label>
          Số ảnh{' '}
          <select value={count} onChange={(e) => setCount(+e.target.value)}>
            {[1, 3, 5, 8].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Khung{' '}
          <select value={box} onChange={(e) => setBox(e.target.value as typeof box)}>
            <option>16:9</option>
            <option>1:1</option>
            <option>9:16</option>
          </select>
        </label>
        <label>
          Kiểu{' '}
          <select value={mode} onChange={(e) => setMode(e.target.value as FitMode)}>
            <option value='cover'>cover</option>
            <option value='contain'>contain</option>
          </select>
        </label>
        <button className='btn primary' disabled={busy} onClick={() => run(syntheticSource())}>
          {busy ? 'Đang lấy…' : 'Lấy từ video mẫu (20 giây)'}
        </button>
        <label className='btn'>
          Chọn video trên máy
          <input type='file' accept='video/*' hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
      </div>
      <label className='switch'>
        <input type='checkbox' checked={legacy} onChange={(e) => setLegacy(e.target.checked)} /> Mô phỏng lỗi của bản gốc: mọi ảnh dùng chung một canvas, URL mã hoá lười
      </label>
      {error && <p className='err'>Không lấy được ảnh: {error}</p>}
      <div className='stats'>
        <Stat label='ảnh' value={thumbs.length} />
        <Stat label='ảnh được chọn' value={pick >= 0 ? `#${pick + 1}` : '—'} />
        <Stat label={`hình vẽ (${mode}), trước khi chuẩn hoá`} value={`${fit.raw.w.toFixed(0)} × ${fit.raw.h.toFixed(0)}`} />
      </div>
      <div className='vt-grid'>
        {thumbs.map((t, i) => {
          const img = shown(i);
          const wrong = bug && bug.imageOf[i] !== i;
          return (
            <figure key={t.index} className={`card vt-thumb${i === pick ? ' vt-pick' : ''}${wrong ? ' vt-wrong' : ''}`}>
              <img src={img.url} width={bw} height={bh} alt={`Khung ở ${t.time.toFixed(1)} giây`} />
              <figcaption>
                #{i + 1} · {t.time.toFixed(1)}s · {(img.score / 1024).toFixed(1)} KB
                {wrong && <span className='warn'> · đang mang ảnh của #{bug!.imageOf[i] + 1}</span>}
              </figcaption>
            </figure>
          );
        })}
      </div>
      {bug && thumbs.length > 1 && (
        <p className='hint'>
          Ảnh #1 chưa từng được mã hoá ở vòng đầu (<code>!best ||</code> ngắt mạch), nên lần đầu nó gọi <code>getURL()</code> là ở vòng 2, khi canvas đang chứa khung #2. Khung ở 0 giây biến mất khỏi kết quả.
        </p>
      )}
      <video ref={videoRef} muted playsInline preload='auto' className='vt-video' />
      {fileName && <p className='muted'>Video: {fileName} (chỉ đọc trên máy bạn, không tải lên đâu cả)</p>}
    </div>
  );
}
