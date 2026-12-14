import { useEffect, useRef, useState } from 'react';
import { inOutOf, makeBackIn, makeElasticOut, makePowerIn, reflect, sample, shapeOf, toCssLinear, type Ease } from '../lib/easing';
import { Stat } from './shared';

type Family = 'power' | 'back' | 'elastic' | 'expo';

function baseIn(family: Family, k: number): Ease {
  switch (family) {
    case 'power':
      return makePowerIn(k);
    case 'back':
      return makeBackIn(k);
    case 'elastic':
      // elastic có sẵn dạng out, lấy in bằng phản chiếu
      return reflect(makeElasticOut(1, 0.15 + k * 0.1));
    case 'expo':
      return (t) => Math.pow(2, 10 * (t - 1));
  }
}

const W = 220;
const H = 140;
const PAD = 30;

function path(f: Ease) {
  return sample(f, 80)
    .map((y, i) => `${i ? 'L' : 'M'}${(PAD + (i / 80) * W).toFixed(1)},${(PAD + (1 - y) * H).toFixed(1)}`)
    .join(' ');
}

function Plot({ f, label, color }: { f: Ease; label: string; color: string }) {
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W + PAD * 2} ${H + PAD * 2}`} width='100%' role='img' aria-label={label}>
        <rect x={PAD} y={PAD} width={W} height={H} fill='none' stroke='currentColor' opacity={0.25} />
        <path d={path(f)} fill='none' stroke={color} strokeWidth={2} />
      </svg>
      <figcaption className='muted' style={{ textAlign: 'center' }}>
        {label}
      </figcaption>
    </figure>
  );
}

export default function EasingAlgebraDemo() {
  const [family, setFamily] = useState<Family>('power');
  const [k, setK] = useState(3);
  const [pinned, setPinned] = useState(true);
  const easeIn = baseIn(family, k);
  const easeOut = reflect(easeIn);
  const easeInOut = inOutOf(easeIn);
  const pin = (f: Ease): Ease => (pinned ? (t) => (t <= 0 ? 0 : t >= 1 ? 1 : f(t)) : f);
  const shape = shapeOf(pin(easeOut));
  const ball = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const f = pin(easeOut);
    const loop = (now: number) => {
      const t = ((now - t0) % 1600) / 1200;
      const y = f(Math.min(1, t));
      if (ball.current) ball.current.style.left = `calc(${(y * 100).toFixed(2)}% - 10px)`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [family, k, pinned]);

  return (
    <div className='page'>
      <p className='hint'>
        Chỉ cần viết dạng "in". Dạng "out" là phản chiếu qua tâm: 1 − in(1 − t). Dạng "inOut" ghép nửa đầu của in với nửa sau của out. Đổi họ và tham số để thấy ba
        đường cong đi cùng nhau.
      </p>
      <div className='toolbar'>
        {(['power', 'back', 'elastic', 'expo'] as Family[]).map((f) => (
          <button key={f} className={'btn' + (family === f ? ' primary' : '')} onClick={() => setFamily(f)}>
            {f}
          </button>
        ))}
        {family !== 'expo' && (
          <label>
            {family === 'power' ? 'số mũ' : family === 'back' ? 'độ lùi' : 'chu kỳ'} <input type='range' min={1} max={6} step={0.5} value={k} onChange={(e) => setK(+e.target.value)} /> {k}
          </label>
        )}
        <label className='switch'>
          <input type='checkbox' checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> kẹp hai đầu
        </label>
      </div>
      <div className='grid' style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <Plot f={pin(easeIn)} label='in' color='#7dd3fc' />
        <Plot f={pin(easeOut)} label='out = 1 − in(1 − t)' color='#34d399' />
        <Plot f={pin(easeInOut)} label='inOut' color='#fcd34d' />
      </div>
      <div className='card' style={{ position: 'relative', height: 28 }}>
        <div ref={ball} className='badge ok' style={{ position: 'absolute', top: 4, width: 20, height: 20, borderRadius: 10 }} />
      </div>
      <div className='stats'>
        <Stat label='out(0)' value={pin(easeOut)(0).toFixed(4)} />
        <Stat label='out(1)' value={pin(easeOut)(1).toFixed(4)} />
        <Stat label='Thấp nhất / cao nhất' value={`${shape.min.toFixed(3)} / ${shape.max.toFixed(3)}`} />
        <Stat label='Số lần đổi chiều' value={shape.turns} />
      </div>
      <div className='card muted' style={{ fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' }}>
        animation-timing-function: {toCssLinear(pin(easeOut), 10)};
      </div>
    </div>
  );
}
