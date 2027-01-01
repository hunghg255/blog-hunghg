import { useEffect, useRef, useState } from 'react';
import { Glide } from '../lib/tgVelocityCarry';
import './TgVelocityCarryDemo.css';

const TABS = ['Tất cả', 'Chưa đọc', 'Nhóm', 'Kênh', 'Lưu trữ'];
const HISTORY = 220;

export default function TgVelocityCarryDemo() {
  const [tab, setTab] = useState(0);
  const [duration, setDuration] = useState(700);
  const glides = useRef([new Glide(0, 0, 0, 1), new Glide(0, 0, 0, 1)]);
  const lenses = useRef<(HTMLDivElement | null)[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedUntil = useRef(0);

  const go = (next: number) => {
    setTab(next);
    const now = performance.now();
    const [plain, carry] = glides.current;
    // bên trên: bắt đầu lại từ vị trí hiện tại với vận tốc 0, như CSS transition bị đổi đích
    glides.current = [new Glide(plain.position(now), next, now, duration, 0), carry.retarget(next, now, duration)];
    pausedUntil.current = now + duration + 200;
  };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const context = canvas.getContext('2d')!;
    const speeds: number[][] = [[], []];
    let raf = requestAnimationFrame(function tick() {
      const now = performance.now();
      const moving = now < pausedUntil.current;
      glides.current.forEach((glide, i) => {
        const lens = lenses.current[i];
        if (lens) lens.style.transform = `translateX(${glide.position(now) * 100}%)`;
        if (moving) {
          speeds[i].push(glide.velocity(now) * 1000);
          if (speeds[i].length > HISTORY) speeds[i].shift();
        }
      });
      const width = (canvas.width = canvas.clientWidth * devicePixelRatio);
      const height = (canvas.height = canvas.clientHeight * devicePixelRatio);
      const peak = Math.max(2, ...speeds.flat().map(Math.abs));
      context.lineWidth = 2 * devicePixelRatio;
      ['#ff6b81', '#3ccf7a'].forEach((color, i) => {
        context.strokeStyle = color;
        context.beginPath();
        speeds[i].forEach((speed, n) => context.lineTo((n / HISTORY) * width, height / 2 - (speed / peak) * height * 0.45));
        context.stroke();
      });
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const jitter = () => {
    // đổi ý liên tục, giống người bấm nhầm tab rồi bấm lại
    [3, 1, 4, 0, 2].forEach((next, i) => setTimeout(() => go(next), i * 190));
  };

  const bar = (i: number, title: string) => (
    <section>
      <p className='hint'>{title}</p>
      <div className='tgvc-bar'>
        <div className='tgvc-lens' ref={(el) => void (lenses.current[i] = el)} />
        {TABS.map((name, n) => (
          <button key={name} className={n === tab ? 'on' : ''} onClick={() => go(n)}>
            {name}
          </button>
        ))}
      </div>
    </section>
  );

  return (
    <div className='page'>
      <h1>Đổi ý giữa chừng</h1>
      <p className='hint'>Bấm một tab, rồi bấm tab khác khi ô sáng còn đang trượt. Hai thanh nhận cùng một lệnh.</p>
      <div className='toolbar'>
        <button className='primary' onClick={jitter}>
          Tự bấm năm lần liền
        </button>
        <label className='switch'>
          Thời lượng {duration}ms
          <input type='range' min={250} max={1600} step={50} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
        </label>
      </div>
      {bar(0, 'Bắt đầu lại từ đứng yên')}
      {bar(1, 'Mang theo vận tốc')}
      <p className='hint'>
        Vận tốc theo thời gian: <span className='err'>đỏ</span> rơi thẳng về 0 mỗi lần đổi đích, <span className='ok'>xanh</span> liền mạch.
      </p>
      <canvas ref={canvasRef} className='tgvc-chart' />
    </div>
  );
}
