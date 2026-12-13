import { useEffect, useRef, useState } from 'react';
import { createEngine, type Engine, type Scheduler, type Target } from '../lib/rafAnimation';
import { Log, Stat, useLog } from './shared';

const STEPS = 10;
const STEP_MS = 100;

/** Khung hình chậm cố ý (20 khung/giây) để độ trễ mỗi bước lộ rõ. */
function slowScheduler(frameMs: number): Scheduler {
  return {
    now: () => performance.now(),
    requestFrame: (cb) => window.setTimeout(cb, frameMs),
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (id) => window.clearTimeout(id as number),
  };
}

function boxTarget(el: HTMLElement): Target {
  let x = 0;
  return {
    read: () => x,
    write: (_p, v) => {
      x = v;
      el.style.transform = `translateX(${v}px)`;
    },
  };
}

function runChain(engine: Engine, target: Target, onEnd: (ms: number) => void) {
  const begin = performance.now();
  let n = 0;
  const step = () => {
    engine
      .animate(target)
      .by('x', 26)
      .duration(STEP_MS)
      .onDone(() => (++n < STEPS ? step() : onEnd(performance.now() - begin)))
      .go();
  };
  target.write('x', 0);
  step();
}

export default function RafAnimationDemo() {
  const boxA = useRef<HTMLDivElement>(null);
  const boxB = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [slow, setSlow] = useState(true);
  const [result, setResult] = useState<{ on?: number; off?: number }>({});
  const [frames, setFrames] = useState(0);
  const log = useLog(8);
  const engines = useRef<{ on: Engine; off: Engine; ui: Engine } | null>(null);

  useEffect(() => {
    const sched = slow ? slowScheduler(50) : undefined;
    engines.current = {
      on: createEngine(sched, { compensateLateness: true }),
      off: createEngine(sched, { compensateLateness: false }),
      ui: createEngine(),
    };
  }, [slow]);

  const start = () => {
    const e = engines.current;
    if (!e || !boxA.current || !boxB.current) return;
    setResult({});
    runChain(e.on, boxTarget(boxA.current), (ms) => setResult((r) => ({ ...r, on: ms })));
    runChain(e.off, boxTarget(boxB.current), (ms) => setResult((r) => ({ ...r, off: ms })));
    const t = window.setInterval(() => setFrames(e.on.stats().frames + e.off.stats().frames), 100);
    window.setTimeout(() => window.clearInterval(t), 3000);
  };

  const scrollDown = () => {
    const el = scroller.current;
    const e = engines.current;
    if (!el || !e) return;
    const target: Target = { read: () => el.scrollTop, write: (_p, v) => (el.scrollTop = v) };
    log.add('Bắt đầu cuộn tới cuối trong 3 giây. Lăn chuột để giành quyền.');
    e.ui
      .animate(target)
      .to('scrollTop', el.scrollHeight - el.clientHeight)
      .duration(3000)
      .onDone(() => log.add(Math.abs(el.scrollTop - (el.scrollHeight - el.clientHeight)) < 2 ? 'Tới cuối.' : 'Bạn đã cuộn tay, hoạt ảnh nhường quyền.', 'ok'))
      .go();
    // hoạt ảnh bị bỏ thuộc tính vẫn chạy hết thời lượng rồi mới báo xong
  };

  const ideal = STEPS * STEP_MS;
  const fmt = (v?: number) => (v === undefined ? '…' : `${Math.round(v)} ms`);

  return (
    <div className='page'>
      <p className='hint'>
        Chuỗi {STEPS} bước, mỗi bước {STEP_MS} ms, bước sau bắt đầu trong callback xong của bước trước. Khung hình luôn đến muộn một chút so với mốc xong. Hộp trên
        lùi mốc bắt đầu của bước sau đúng bằng độ muộn đó, hộp dưới thì không, nên cộng dồn trễ.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={start}>
          Chạy chuỗi {STEPS} bước
        </button>
        <label className='switch'>
          <input type='checkbox' checked={slow} onChange={(e) => setSlow(e.target.checked)} /> khung hình chậm (20/giây)
        </label>
      </div>
      <div className='card' style={{ display: 'grid', gap: 10 }}>
        <div>
          <div className='muted'>Có bù độ trễ</div>
          <div ref={boxA} className='badge ok' style={{ width: 24, height: 24 }} />
        </div>
        <div>
          <div className='muted'>Không bù</div>
          <div ref={boxB} className='badge warn' style={{ width: 24, height: 24 }} />
        </div>
      </div>
      <div className='stats'>
        <Stat label='Lý tưởng' value={`${ideal} ms`} />
        <Stat label='Có bù' value={fmt(result.on)} />
        <Stat label='Không bù' value={fmt(result.off)} />
        <Stat label='Khung đã chạy' value={frames} />
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={scrollDown}>
          Cuộn tới cuối bằng hoạt ảnh
        </button>
      </div>
      <div ref={scroller} className='card' style={{ height: 120, overflow: 'auto' }}>
        {Array.from({ length: 40 }, (_, i) => (
          <div key={i} className='muted'>
            Dòng {i + 1}
          </div>
        ))}
      </div>
      <Log lines={log.lines} />
    </div>
  );
}
