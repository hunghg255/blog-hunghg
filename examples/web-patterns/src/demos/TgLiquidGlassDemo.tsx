import { useEffect, useRef, useState } from 'react';
import { createGlass, type Glass } from '../lib/tgLiquidGlass';
import { num } from './tgPerf';
import './TgLiquidGlassDemo.css';

const WIDTH = 720;
const HEIGHT = 380;

function paintBackground(scale: number) {
  const canvas = new OffscreenCanvas(WIDTH * scale, HEIGHT * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  const sky = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  for (const [at, color] of [[0, '#2b1055'], [0.5, '#c2416c'], [1, '#ffb25b']] as const) sky.addColorStop(at, color);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.strokeStyle = 'rgb(255 255 255 / 0.28)';
  for (let x = 0; x < WIDTH; x += 24) ctx.strokeRect(x + 0.5, -1, 24, HEIGHT + 2);
  for (let y = 0; y < HEIGHT; y += 24) ctx.strokeRect(-1, y + 0.5, WIDTH + 2, 24);
  ctx.fillStyle = '#fff';
  ctx.font = '700 30px system-ui, sans-serif';
  for (const [i, text] of ['Chữ và đường kẻ cong theo mép kính', 'Giữa tấm kính thì vẫn thẳng', 'Kéo tấm kính đi quanh để xem'].entries()) ctx.fillText(text, 40, 90 + i * 100);
  return canvas;
}

export default function TgLiquidGlassDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const glass = useRef<ReturnType<typeof createGlass>>(null);
  const [options, setOptions] = useState({ thickness: 26, index: 1.5, strength: 0.15 });
  const [position, setPosition] = useState({ x: 260, y: 180 });
  const [failed, setFailed] = useState(false);
  const scale = Math.min(2, window.devicePixelRatio || 1);

  useEffect(() => {
    const made = createGlass(canvas.current!);
    if (!made) return setFailed(true);
    made.setImage(paintBackground(scale));
    glass.current = made;
  }, [scale]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const shape: Glass = { x: position.x * scale, y: position.y * scale, halfWidth: 150 * scale, halfHeight: 58 * scale, radius: 58 * scale, index: options.index, thickness: options.thickness * scale, strength: options.strength };
      glass.current?.draw(shape);
    });
    return () => cancelAnimationFrame(frame);
  }, [position, options, scale]);

  const move = (e: React.PointerEvent) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.buttons) return;
    const box = e.currentTarget.getBoundingClientRect();
    setPosition({ x: ((e.clientX - box.left) / box.width) * WIDTH, y: ((e.clientY - box.top) / box.height) * HEIGHT });
  };
  const slider = (key: keyof typeof options, label: string, min: number, max: number, step: number) => (
    <label>
      {label} <input type='range' min={min} max={max} step={step} value={options[key]} onChange={(e) => setOptions((old) => ({ ...old, [key]: Number(e.target.value) }))} /> <span>{num(options[key], 2)}</span>
    </label>
  );
  return (
    <div className='page'>
      <h1>Kính lỏng trong một shader</h1>
      <p className='hint'>Kéo trên ảnh để dời tấm kính. Chiết suất bằng 1 thì kính biến mất, chỉ còn viền sáng.</p>
      {failed && <p className='err'>Trình duyệt này không có WebGL.</p>}
      <canvas ref={canvas} role='img' aria-label='Tấm kính kéo được trên nền ô lưới' className='tglg' width={WIDTH * scale} height={HEIGHT * scale} onPointerDown={move} onPointerMove={move} />
      <div className='toolbar tglg-tools'>
        {slider('index', 'Chiết suất', 1, 2.2, 0.05)}
        {slider('thickness', 'Bề rộng mép', 4, 58, 1)}
        {slider('strength', 'Độ bẻ', 0, 0.75, 0.01)}
      </div>
    </div>
  );
}
