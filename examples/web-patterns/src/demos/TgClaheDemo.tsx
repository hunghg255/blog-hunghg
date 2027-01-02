import { useEffect, useRef, useState } from 'react';
import { enhance, equalizeWhole } from '../lib/tgClahe';
import { num } from './tgPerf';
import './TgClaheDemo.css';

const WIDTH = 480;
const HEIGHT = 320;

/** Ảnh đêm tự vẽ: trời gần đen, nhà tối, vài ô cửa sáng, thêm nhiễu hạt như ảnh điện thoại. */
function nightPhoto() {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#0a0c18');
  sky.addColorStop(1, '#1d1a2c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#e8dfc0';
  ctx.beginPath();
  ctx.arc(400, 60, 22, 0, 7);
  ctx.fill();
  for (let i = 0; i < 9; i++) {
    const [x, top] = [i * 55 - 8, 130 + ((i * 53) % 90)];
    ctx.fillStyle = `hsl(${200 + ((i * 37) % 140)} 30% ${7 + (i % 3) * 2}%)`;
    ctx.fillRect(x, top, 50, HEIGHT);
    for (let w = 0; w < 12; w++) {
      ctx.fillStyle = (i * 7 + w * 5) % 11 === 0 ? '#ffd27a' : `hsl(${200 + ((i * 37) % 140)} 25% ${11 + (w % 4)}%)`;
      ctx.fillRect(x + 7 + (w % 3) * 14, top + 12 + Math.floor(w / 3) * 26, 9, 14);
    }
  }
  const image = ctx.getImageData(0, 0, WIDTH, HEIGHT);
  for (let p = 0; p < image.data.length; p += 4) {
    const noise = (Math.random() - 0.5) * 7;
    for (let c = 0; c < 3; c++) image.data[p + c] += noise;
  }
  return image;
}

export default function TgClaheDemo() {
  const views = [useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null)];
  const [photo, setPhoto] = useState(nightPhoto);
  const [amount, setAmount] = useState(1);
  const [clip, setClip] = useState(4);
  const [took, setTook] = useState(0);

  useEffect(() => {
    const copies = views.map(() => new ImageData(photo.data.slice(), photo.width, photo.height));
    equalizeWhole(copies[1].data);
    const start = performance.now();
    enhance(copies[2].data, photo.width, photo.height, amount, clip);
    setTook(performance.now() - start);
    views.forEach((view, i) => view.current!.getContext('2d')!.putImageData(copies[i], 0, 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, amount, clip]);

  const open = async (file: File | undefined) => {
    if (!file) return;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, WIDTH / bitmap.width);
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    setPhoto(ctx.getImageData(0, 0, canvas.width, canvas.height));
  };

  return (
    <div className='page'>
      <h1>Nút làm đẹp ảnh tối</h1>
      <p className='hint'>Chọn ảnh tối của bạn để thử. Ảnh được xử lý ngay trong trình duyệt, không gửi đi đâu. Telegram đặt trần 1,25, rất nhẹ tay.</p>
      <div className='toolbar'>
        <input type='file' accept='image/*' aria-label='Chọn ảnh' onChange={(e) => void open(e.target.files?.[0])} />
        <label>
          Mức <input type='range' min={0} max={1} step={0.05} value={amount} onChange={(e) => setAmount(Number(e.target.value))} /> {num(amount * 100)}%
        </label>
        <label>
          Trần <input type='range' min={1} max={12} step={0.25} value={clip} onChange={(e) => setClip(Number(e.target.value))} /> {num(clip, 2)}
        </label>
      </div>
      <div className='tgcl'>
        {['ảnh gốc', 'một bảng cho cả ảnh', `16 ô, có trần (${num(took, 1)} ms)`].map((label, i) => (
          <figure key={i}>
            <canvas ref={views[i]} role='img' aria-label={label} width={photo.width} height={photo.height} />
            <figcaption>{label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
