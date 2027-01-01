import { useEffect, useRef, useState } from 'react';
import { packedBlur, slidingBlur, slowBlur } from '../lib/tgFastBlur';
import { Bars, breathe, timed, useRun, type Bar } from './tgPerf';

const WIDTH = 480;
const HEIGHT = 270;

/** "Ảnh" tự vẽ: bầu trời, núi, và chữ để thấy rõ độ mờ. */
function paint(ctx: CanvasRenderingContext2D) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#1b3a6b');
  sky.addColorStop(1, '#ffb06a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath();
  ctx.arc(350, 90, 34, 0, 7);
  ctx.fill();
  for (const [color, base, size] of [['#3d4f7a', 200, 70], ['#26325a', 230, 50], ['#141a33', 260, 36]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, HEIGHT);
    for (let x = 0; x <= WIDTH; x += 8) ctx.lineTo(x, base - Math.abs(Math.sin(x / size) * size * 0.8));
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.font = '700 34px system-ui, sans-serif';
  ctx.fillText('Cửa sổ trượt', 28, 60);
}

export default function TgFastBlurDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const source = useRef<ImageData>(null);
  const [radius, setRadius] = useState(12);
  const [bars, setBars] = useState<Bar[]>([]);

  const blurred = (blur: typeof packedBlur, r: number) => {
    const data = source.current!.data.slice();
    const time = timed(() => {
      data.set(source.current!.data);
      blur(data, WIDTH, HEIGHT, r);
    }, blur === slowBlur ? 1 : 5);
    return { data, time };
  };

  useEffect(() => {
    const ctx = canvas.current!.getContext('2d', { willReadFrequently: true })!;
    if (!source.current) {
      paint(ctx);
      source.current = ctx.getImageData(0, 0, WIDTH, HEIGHT);
    }
    const data = source.current.data.slice();
    if (radius) packedBlur(data, WIDTH, HEIGHT, radius);
    ctx.putImageData(new ImageData(data, WIDTH, HEIGHT), 0, 0);
  }, [radius]);

  const { button } = useRun(async () => {
    const result: Bar[] = [];
    for (const r of [4, 60]) {
      for (const [label, blur, tone] of [['cộng lại cả cửa sổ', slowBlur, 'err'], ['cửa sổ trượt', slidingBlur, undefined], ['trượt + gói 2 kênh', packedBlur, 'ok']] as const) {
        await breathe();
        result.push({ label: `r = ${r}, ${label}`, value: blurred(blur, r).time, tone });
      }
    }
    setBars(result);
  });

  return (
    <div className='page'>
      <h1>Làm mờ với chi phí không đổi</h1>
      <p className='hint'>Kéo bán kính từ 0 tới 127. Ảnh được tính lại hoàn toàn ở mỗi nấc, bằng JavaScript, trên luồng chính.</p>
      <canvas ref={canvas} width={WIDTH} height={HEIGHT} style={{ width: '100%', maxWidth: 560, display: 'block', borderRadius: 10 }} />
      <div className='toolbar' style={{ marginTop: 12 }}>
        <label className='switch'>
          Bán kính {radius}
          <input type='range' min={0} max={127} value={radius} onChange={(e) => setRadius(Number(e.target.value))} />
        </label>
        {button('Đo ba cách')}
      </div>
      {bars.length > 0 && <Bars bars={bars} title={`Ảnh ${WIDTH}×${HEIGHT}, hai lượt ngang và dọc`} />}
    </div>
  );
}
