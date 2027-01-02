import { useEffect, useMemo, useRef, useState } from 'react';
import { RangeTree, scanRange } from '../lib/tgRangeTree';
import { Stat } from './shared';
import { ms, num } from './tgPerf';

const POINTS = 1_000_000;
const WIDTH = 800;
const HEIGHT = 220;

function makeSeries() {
  const values = new Float64Array(POINTS);
  let level = 500;
  for (let i = 0; i < POINTS; i++) {
    level += Math.random() * 8 - 4 + (500 - level) * 0.0005;
    values[i] = level + Math.sin(i / 60_000) * 200;
  }
  for (let i = 0; i < 12; i++) values[Math.floor(Math.random() * POINTS)] += 400; // vài đỉnh nhọn
  return values;
}

export default function TgRangeTreeDemo() {
  const values = useMemo(makeSeries, []);
  const tree = useMemo(() => new RangeTree(values), [values]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [from, setFrom] = useState(20);
  const [size, setSize] = useState(40);
  const [useTree, setUseTree] = useState(true);
  const [cost, setCost] = useState({ range: 0, draw: 0 });

  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    const start = Math.floor((POINTS * Math.min(from, 100 - size)) / 100);
    const end = Math.min(POINTS, start + Math.floor((POINTS * size) / 100));
    const t0 = performance.now();
    // hỏi nhiều lần rồi chia đều: một lần hỏi cây quá nhanh so với độ mịn của đồng hồ
    const repeat = useTree ? 2000 : 1;
    let low = 0;
    let high = 0;
    for (let i = 0; i < repeat; i++) [low, high] = useTree ? tree.range(start, end) : scanRange(values, start, end);
    const t1 = performance.now();
    const y = (v: number) => HEIGHT - 8 - ((v - low) / (high - low || 1)) * (HEIGHT - 16);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = '#2aabee';
    ctx.beginPath();
    if (useTree) {
      const columns = tree.columns(start, end, WIDTH);
      for (let x = 0; x < WIDTH; x++) {
        ctx.moveTo(x + 0.5, y(columns[x * 2 + 1]) - 0.5);
        ctx.lineTo(x + 0.5, y(columns[x * 2]) + 0.5);
      }
    } else {
      for (let i = start; i < end; i++) ctx.lineTo(((i - start) / (end - start)) * WIDTH, y(values[i]));
    }
    ctx.stroke();
    ctx.getImageData(0, 0, 1, 1); // ép canvas vẽ xong ngay, không thì số đo thiếu phần vẽ
    setCost({ range: (t1 - t0) / repeat, draw: performance.now() - t1 });
  }, [from, size, useTree, tree, values]);

  return (
    <div className='page'>
      <h1>Kéo vùng chọn trên một triệu điểm</h1>
      <p className='hint'>Trục dọc luôn vừa khít phần đang xem, nên mỗi lần kéo phải tìm lại số lớn nhất và nhỏ nhất.</p>
      <canvas ref={canvas} width={WIDTH} height={HEIGHT} style={{ width: '100%', display: 'block', background: 'var(--surface)', borderRadius: 10 }} />
      <div className='toolbar' style={{ marginTop: 12 }}>
        <label className='switch'>
          Vị trí
          <input type='range' min={0} max={100} step={0.1} value={from} onChange={(e) => setFrom(Number(e.target.value))} />
        </label>
        <label className='switch'>
          Độ rộng
          <input type='range' min={1} max={100} step={0.5} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={useTree} onChange={(e) => setUseTree(e.target.checked)} />
          Dùng cây
        </label>
      </div>
      <div className='stats'>
        <Stat label='tìm min và max' value={cost.range < 0.01 ? `${num(cost.range * 1000, 2)} µs` : ms(cost.range)} />
        <Stat label='vẽ đường' value={ms(cost.draw)} />
        <Stat label='điểm trong vùng chọn' value={num((POINTS * size) / 100)} />
      </div>
      <p className='hint'>Bỏ tích "Dùng cây" để quay về cách quét từng điểm và nối từng đoạn thẳng, rồi kéo lại.</p>
    </div>
  );
}
