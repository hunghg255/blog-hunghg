import { useEffect, useRef, useState } from 'react';
import { createIdleWarmup } from '../lib/tgIdleWarmup';
import { Log, Stat, useLog } from './shared';
import './TgIdleWarmupDemo.css';

const EFFECTS = [
  { name: 'Kính mờ', cost: 40 },
  { name: 'Hạt spoiler', cost: 190 },
  { name: 'Viền sáng', cost: 25 },
  { name: 'Pháo hoa', cost: 260 },
  { name: 'Gợn nước', cost: 110 },
];

const burn = (ms: number) => {
  const until = performance.now() + ms;
  while (performance.now() < until);
};

export default function TgIdleWarmupDemo() {
  const [warm, setWarm] = useState<boolean[]>(() => EFFECTS.map(() => false));
  const warmRef = useRef(warm);
  const [worst, setWorst] = useState(0);
  const barRef = useRef<HTMLDivElement>(null);
  const warmupRef = useRef<ReturnType<typeof createIdleWarmup> | undefined>(undefined);
  const { lines, add } = useLog(12);

  const compile = (index: number) => {
    if (warmRef.current[index]) return;
    burn(EFFECTS[index].cost); // giả lập biên dịch shader đồng bộ ở lần vẽ đầu
    warmRef.current = warmRef.current.map((value, i) => value || i === index);
    setWarm(warmRef.current);
  };

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let recent: number[] = [];
    const tick = () => {
      const now = performance.now(); // lúc thật sự được chạy, không phải lúc trình duyệt hẹn
      recent = [...recent, now - last].slice(-120);
      last = now;
      if (barRef.current) barRef.current.style.transform = `translateX(${(Math.sin(now / 400) + 1) * 50}%)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const timer = setInterval(() => setWorst(Math.round(Math.max(0, ...recent))), 300);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      warmupRef.current?.stop();
    };
  }, []);

  const reset = () => {
    warmupRef.current?.stop();
    warmRef.current = EFFECTS.map(() => false);
    setWarm(warmRef.current);
  };

  const warmGently = () => {
    reset();
    add('Chờ yên 1 giây rồi bắt đầu', 'muted');
    warmupRef.current = createIdleWarmup(
      EFFECTS.map((_, i) => () => compile(i)),
      {
        startQuietMs: 1000,
        inputQuietMs: 800,
        onStep: ({ index, stallMs, restMs }) =>
          add(`${EFFECTS[index].name}: khựng ${Math.round(stallMs)}ms, nghỉ ${restMs}ms`, stallMs > 50 ? 'warn' : 'ok'),
        onDone: () => add('Đã nóng hết', 'ok'),
      },
    );
  };

  const warmAll = () => {
    reset();
    const startedAt = performance.now();
    EFFECTS.forEach((_, i) => compile(i));
    add(`Làm một lượt: đứng hình ${Math.round(performance.now() - startedAt)}ms liền`, 'err');
  };

  const show = (index: number) => {
    const startedAt = performance.now();
    compile(index);
    const ms = Math.round(performance.now() - startedAt);
    add(`${EFFECTS[index].name}: ${ms > 5 ? `lạnh, chờ ${ms}ms` : 'đã nóng, hiện ngay'}`, ms > 5 ? 'err' : 'ok');
  };

  return (
    <div
      className='page tgiw'
      onKeyDown={() => warmupRef.current?.noteInput()}
      onWheel={() => warmupRef.current?.noteInput()}
      onPointerDown={() => warmupRef.current?.noteInput()}
    >
      <h1>Làm nóng hiệu ứng lúc rảnh, khựng nhiều thì nghỉ lâu</h1>
      <p className='hint'>
        Mỗi hiệu ứng tốn một lần "biên dịch" ở lần dùng đầu. Thử bấm một hiệu ứng khi còn lạnh, rồi so hai cách làm nóng. Trong lúc
        làm nóng, bấm vào trang thì việc đó tự lùi lại.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={warmGently}>
          Làm nóng từng bước
        </button>
        <button onClick={warmAll}>Làm hết một lượt</button>
        <button onClick={reset}>Làm lạnh lại</button>
      </div>
      <div className='tgiw-track'>
        <div ref={barRef} className='tgiw-rail'>
          <i />
        </div>
      </div>
      <div className='stats'>
        <Stat label='khung chậm nhất gần đây' value={`${worst}ms`} />
        <Stat label='hiệu ứng đã nóng' value={`${warm.filter(Boolean).length}/${EFFECTS.length}`} />
      </div>
      <div className='toolbar'>
        {EFFECTS.map((effect, i) => (
          <button key={effect.name} className={warm[i] ? 'tgiw-warm' : ''} onClick={() => show(i)}>
            {effect.name}
          </button>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
