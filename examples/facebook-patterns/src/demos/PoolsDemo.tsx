import { useEffect, useMemo, useRef, useState } from 'react';
import { browserImageLoader, createCanvasPool, createImageSizeCache, createPersistentFrame } from '../lib/pools';
import { Log, Stat, useLog } from './shared';
import './PoolsDemo.css';

const svg = (w: number, h: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"></svg>`)}`;
const IMAGES = [svg(640, 480), svg(1080, 1350), svg(1920, 1080), svg(400, 400), svg(1200, 628)];
const BROKEN = 'data:image/png;base64,AAAA';

export default function PoolsDemo() {
  const { lines, add, clear } = useLog(50);
  const addRef = useRef(add);
  addRef.current = add;

  // ---- 1. rAF không ngủ ----
  const [frames, setFrames] = useState({ raf: 0, persistent: 0, hiddenTicks: 0, created: 0, reused: 0 });
  useEffect(() => {
    let alive = true;
    let raf = 0;
    let persistent = 0;
    let hiddenTicks = 0;
    const pf = createPersistentFrame({
      raf: (cb) => requestAnimationFrame(cb),
      caf: (id) => cancelAnimationFrame(id),
      setTimeout: (cb, ms) => window.setTimeout(cb, ms),
      clearTimeout: (id) => window.clearTimeout(id),
      isHidden: () => document.hidden,
      onVisibilityChange: (cb) => document.addEventListener('visibilitychange', cb),
    });
    const loopRaf = () => {
      if (!alive) return;
      raf++;
      requestAnimationFrame(loopRaf);
    };
    const loopP = () => {
      if (!alive) return;
      persistent++;
      if (document.hidden) hiddenTicks++;
      pf.request(loopP);
    };
    requestAnimationFrame(loopRaf);
    pf.request(loopP);
    const vis = () => addRef.current(document.hidden ? 'tab ẩn: rAF dừng, bản "không ngủ" chuyển sang setTimeout' : `tab hiện lại: bản "không ngủ" đã chạy ${hiddenTicks} lần trong lúc ẩn`, 'muted');
    document.addEventListener('visibilitychange', vis);
    const t = window.setInterval(() => {
      const s = pf.poolStats();
      setFrames({ raf, persistent, hiddenTicks, created: s.created, reused: s.reused });
    }, 250);
    return () => {
      alive = false;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);

  // ---- 2. cache kích thước ảnh ----
  const [legacy, setLegacy] = useState(false);
  const cache = useMemo(() => createImageSizeCache({ load: browserImageLoader, maxEntries: 3, ttlMs: 60_000, legacy }), [legacy]);
  const [cacheInfo, setCacheInfo] = useState({ size: 0, loads: 0, hits: 0, joined: 0 });
  const refresh = () => setCacheInfo({ size: cache.size(), ...cache.stats() });
  useEffect(refresh, [cache]); // eslint-disable-line react-hooks/exhaustive-deps

  async function askSameFive() {
    const res = await Promise.all([0, 1, 2, 3, 4].map(() => cache.get(IMAGES[0])));
    addRef.current(`5 người hỏi cùng ảnh: ${res[0].width}×${res[0].height}`, 'ok');
    refresh();
  }
  async function askAll() {
    for (const src of IMAGES) {
      const r = await cache.get(src);
      addRef.current(`ảnh ${IMAGES.indexOf(src) + 1}: ${r.width}×${r.height}`);
    }
    refresh();
  }
  async function askBroken() {
    try {
      const r = await cache.get(BROKEN);
      addRef.current(`ảnh lỗi: nhận ${r.width}×${r.height} và giữ trong cache = ${cache.has(BROKEN)}`, 'warn');
    } catch (e) {
      addRef.current(`ảnh lỗi: báo lỗi "${(e as Error).message.slice(0, 40)}…", không lưu vào cache`, 'ok');
    }
    refresh();
  }

  // ---- 3. canvas pool ----
  const stageRef = useRef<HTMLDivElement>(null);
  const pool = useMemo(
    () =>
      createCanvasPool({ width: 96, height: 96, dpr: typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1 }, () => {
        const canvas = document.createElement('canvas');
        return { canvas, ctx: canvas.getContext('2d')! };
      }),
    [],
  );
  const [poolInfo, setPoolInfo] = useState({ created: 0, free: 0, used: 0 });
  function play() {
    const stage = stageRef.current;
    if (!stage) return;
    pool.freeAll();
    stage.replaceChildren();
    const layers = [0, 1, 2].map(() => pool.get());
    pool.clearAllUsed();
    const dpr = window.devicePixelRatio || 1;
    const start = performance.now();
    const colors = ['#1877f2', '#34d399', '#f59e0b'];
    layers.forEach((l) => stage.appendChild(l.canvas));
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / 900);
      layers.forEach((l, i) => {
        l.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        l.ctx.clearRect(0, 0, 96, 96);
        l.ctx.fillStyle = colors[i];
        l.ctx.beginPath();
        l.ctx.arc(48, 48, 10 + p * (14 + i * 10), 0, Math.PI * 2);
        l.ctx.globalAlpha = 1 - p * 0.6;
        l.ctx.fill();
      });
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setPoolInfo(pool.stats());
  }

  return (
    <div className='page pl-demo'>
      <h1>Pool: object, canvas, kích thước ảnh</h1>
      <section className='card pl-box'>
        <h2>1. requestAnimationFrame không ngủ</h2>
        <p className='hint'>Chuyển sang tab khác vài giây rồi quay lại. rAF thường đứng yên khi tab ẩn; bản "không ngủ" vẫn chạy bằng setTimeout (trình duyệt hãm còn khoảng 1 lần/giây).</p>
        <div className='stats'>
          <Stat label='rAF thường' value={frames.raf} />
          <Stat label='bản không ngủ' value={frames.persistent} />
          <Stat label='chạy lúc tab ẩn' value={frames.hiddenTicks} />
          <Stat label='object tạo / tái dùng' value={`${frames.created} / ${frames.reused}`} />
        </div>
      </section>
      <section className='card pl-box'>
        <h2>2. Cache kích thước ảnh (tối đa 3 mục)</h2>
        <div className='toolbar'>
          <button className='btn' onClick={askSameFive}>
            5 lần hỏi cùng ảnh
          </button>
          <button className='btn' onClick={askAll}>
            Hỏi 5 ảnh khác nhau
          </button>
          <button className='btn' onClick={askBroken}>
            Hỏi ảnh lỗi
          </button>
          <label className='switch'>
            <input type='checkbox' checked={legacy} onChange={(e) => setLegacy(e.target.checked)} /> như bản gốc
          </label>
        </div>
        <div className='stats'>
          <Stat label='mục trong cache' value={cacheInfo.size} />
          <Stat label='lần tải thật' value={cacheInfo.loads} />
          <Stat label='trúng cache' value={cacheInfo.hits} />
          <Stat label='ghép vào lần tải đang chạy' value={cacheInfo.joined} />
        </div>
      </section>
      <section className='card pl-box'>
        <h2>3. Pool canvas cho animation</h2>
        <div className='toolbar'>
          <button className='btn primary' onClick={play}>
            Phát (3 lớp)
          </button>
          <span className='hint'>
            canvas đã tạo: {poolInfo.created}, đang dùng: {poolInfo.used}, rảnh: {poolInfo.free}
          </span>
        </div>
        <div className='pl-stage' ref={stageRef} />
      </section>
      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
