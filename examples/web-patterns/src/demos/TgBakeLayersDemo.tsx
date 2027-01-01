import { useEffect, useRef, useState } from 'react';
import { bakeWhenStill } from '../lib/tgBakeLayers';
import { Stat } from './shared';
import { Bars, num, timed, useRun, type Bar } from './tgPerf';
import './TgBakeLayersDemo.css';

const SHAPES = ['★', '♥', '☂', '✈', '☕', '♫', '✿', '☾'];

/** Nền loang màu: canvas bé xíu, CSS kéo giãn. */
function paintGradient(canvas: HTMLCanvasElement, phase: number) {
  canvas.width = canvas.height = 60;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7fa381';
  ctx.fillRect(0, 0, 60, 60);
  ['#fff5c5', '#336f55', '#fbe37d'].forEach((color, i) => {
    const angle = (phase * Math.PI) / 4 + (i * Math.PI * 2) / 3;
    const x = 30 + Math.cos(angle) * 20;
    const y = 30 + Math.sin(angle) * 20;
    const blob = ctx.createRadialGradient(x, y, 0, x, y, 30);
    blob.addColorStop(0, color);
    blob.addColorStop(1, `${color}00`);
    ctx.fillStyle = blob;
    ctx.fillRect(0, 0, 60, 60);
  });
}

function paintPattern(canvas: HTMLCanvasElement) {
  canvas.width = canvas.clientWidth * devicePixelRatio;
  canvas.height = canvas.clientHeight * devicePixelRatio;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  ctx.font = '26px serif';
  for (let y = 0, n = 0; y < canvas.clientHeight + 30; y += 38) {
    for (let x = (y / 38) % 2 ? 0 : 22; x < canvas.clientWidth; x += 46) ctx.fillText(SHAPES[n++ * 5 % SHAPES.length], x, y);
  }
}

export default function TgBakeLayersDemo() {
  const gradient = useRef<HTMLCanvasElement>(null);
  const pattern = useRef<HTMLCanvasElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const control = useRef<ReturnType<typeof bakeWhenStill> | null>(null);
  const phase = useRef(0);
  const [enabled, setEnabled] = useState(true);
  const [baked, setBaked] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const [stats, setStats] = useState({ fps: 0, worst: 0 });
  const [bars, setBars] = useState<Bar[]>([]);

  useEffect(() => {
    paintGradient(gradient.current!, phase.current);
    paintPattern(pattern.current!);
    if (!enabled) return;
    const made = bakeWhenStill({
      layers: [gradient.current!, pattern.current!],
      quietMs: 1000,
      onSwitch: setBaked,
      paint(ctx, width, height) {
        ctx.imageSmoothingQuality = 'medium';
        ctx.drawImage(gradient.current!, 0, 0, width, height);
        ctx.globalCompositeOperation = 'soft-light';
        ctx.globalAlpha = 0.6; // phải khớp opacity của lớp thật trong CSS
        ctx.drawImage(pattern.current!, 0, 0, width, height);
      },
    });
    control.current = made;
    const observer = new ResizeObserver(() => {
      made.changed(); // trả lớp thật trước, rồi mới vẽ lại hoạ tiết theo cỡ mới
      paintPattern(pattern.current!);
    });
    observer.observe(scroller.current!);
    return () => {
      observer.disconnect();
      made.dispose();
      control.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    if (!scrolling) return;
    let frame = 0;
    let last = performance.now();
    let since = last;
    let count = 0;
    let worst = 0;
    let direction = 4;
    const loop = (now: number) => {
      const el = scroller.current!;
      el.scrollTop += direction;
      if (el.scrollTop <= 0 || el.scrollTop + el.clientHeight >= el.scrollHeight - 1) direction = -direction;
      worst = Math.max(worst, now - last);
      last = now;
      count++;
      if (now - since > 1000) {
        setStats({ fps: (count * 1000) / (now - since), worst });
        since = now;
        count = worst = 0;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [scrolling]);

  /** như khi gửi tin: nền xoay sang màu khác */
  const turn = () => {
    control.current?.changed();
    let step = 0;
    const move = () => {
      phase.current += 1 / 30;
      paintGradient(gradient.current!, phase.current);
      control.current?.changed();
      if (++step < 30) requestAnimationFrame(move);
    };
    requestAnimationFrame(move);
  };

  /** cùng phép tính mà trình duyệt phải làm ở mỗi khung khi không có GPU, trên một màn hình 1600×900 */
  const { button } = useRun(async () => {
    const sheet = () => new OffscreenCanvas(1600, 900).getContext('2d', { willReadFrequently: true })!;
    const [back, shapes, screen] = [sheet(), sheet(), sheet()];
    back.drawImage(gradient.current!, 0, 0, 1600, 900);
    shapes.drawImage(pattern.current!, 0, 0, 1600, 900);
    const blend = () => {
      screen.globalCompositeOperation = 'source-over';
      screen.globalAlpha = 1;
      screen.drawImage(back.canvas, 0, 0);
      screen.globalCompositeOperation = 'soft-light';
      screen.globalAlpha = 0.6;
      screen.drawImage(shapes.canvas, 0, 0);
      screen.getImageData(0, 0, 1, 1);
    };
    blend();
    const baked = sheet();
    baked.drawImage(screen.canvas, 0, 0);
    const copy = () => {
      screen.globalCompositeOperation = 'source-over';
      screen.globalAlpha = 1;
      screen.drawImage(baked.canvas, 0, 0);
      screen.getImageData(0, 0, 1, 1);
    };
    setBars([
      { label: 'hoà trộn hai lớp', value: timed(blend, 9), tone: 'err' },
      { label: 'chép một ảnh', value: timed(copy, 9), tone: 'ok' },
    ]);
  });

  return (
    <div className='page'>
      <h1>Gộp lớp hoà trộn khi nền đứng yên</h1>
      <p className='hint'>Nền gồm một lớp loang màu và một lớp hoạ tiết hoà kiểu soft-light. Yên 1 giây thì hai lớp thành một ảnh.</p>
      <div className='toolbar'>
        <button className='primary' onClick={() => setScrolling(!scrolling)}>
          {scrolling ? 'Dừng cuộn' : 'Tự cuộn'}
        </button>
        <button onClick={turn}>Xoay nền</button>
        <label className='switch'>
          <input type='checkbox' checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Cho phép gộp
        </label>
        {button('Đo bằng CPU')}
        <span className={`badge ${baked ? 'ok' : 'err'}`}>{baked ? 'một ảnh' : 'hai lớp đang hoà trộn'}</span>
      </div>
      <div className='stats'>
        <Stat label='khung/giây khi cuộn' value={num(stats.fps)} />
        <Stat label='khung lâu nhất' value={`${num(stats.worst)} ms`} />
      </div>
      {bars.length > 0 && <Bars bars={bars} title='Một khung 1600×900, tính bằng CPU' />}
      <div className='tgbl'>
        <div className='tgbl-layers'>
          <canvas ref={gradient} />
          <canvas ref={pattern} className='blend' />
        </div>
        <div className='tgbl-chat' aria-hidden ref={scroller}>
          {Array.from({ length: 60 }, (_, i) => (
            <p key={i} className={i % 3 ? '' : 'out'}>
              {['Nền này đẹp thế', 'Hoạ tiết mờ mờ phía sau ấy hả?', 'Ừ, cuộn vẫn mượt nữa'][i % 3]}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
