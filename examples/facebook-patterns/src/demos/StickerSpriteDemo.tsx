import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_ANIMATION_TIME,
  DEFAULT_FRAME_MS,
  drawSpriteSheet,
  frameStyle,
  isAnimatedWebPSupported,
  preloadImage,
  resetWebPCache,
  shouldStop,
  type AnimationTrigger,
  type SpriteSpec,
} from '../lib/stickerSprite';
import { Log, Stat, useLog } from './shared';
import './StickerSpriteDemo.css';

type Tab = 'play' | 'bleed' | 'webp';

const SPEC: SpriteSpec = {
  width: 96,
  height: 96,
  frameCount: 12,
  framesPerRow: 4,
  framesPerCol: 3,
  frameMs: DEFAULT_FRAME_MS,
  spritePadding: 8,
  paddedBase: 240,
};

/** Một con mặt cười nhún nhảy: frame 0 là tư thế đứng yên. */
function drawBounce(ctx: CanvasRenderingContext2D, f: number, w: number, h: number) {
  const t = (f / SPEC.frameCount) * Math.PI * 2;
  const jump = Math.max(0, Math.sin(t)) * h * 0.22;
  const squash = 1 + Math.max(0, -Math.sin(t)) * 0.18;
  const tilt = Math.sin(t * 2) * 0.25;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h * 0.62 - jump);
  ctx.rotate(tilt);
  ctx.scale(squash, 1 / squash);
  ctx.fillStyle = '#ffcc33';
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2a00';
  ctx.beginPath();
  ctx.arc(-w * 0.1, -h * 0.06, w * 0.035, 0, Math.PI * 2);
  ctx.arc(w * 0.1, -h * 0.06, w * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = w * 0.025;
  ctx.strokeStyle = '#3a2a00';
  ctx.beginPath();
  ctx.arc(0, h * 0.02, w * 0.13, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.restore();
  // bóng dưới chân
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.93, w * (0.24 - jump / h / 3), h * 0.04, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Frame tràn viền, hai màu xen kẽ: thu nhỏ là thấy màu frame bên cạnh lem vào mép. */
function drawBleed(ctx: CanvasRenderingContext2D, f: number, w: number, h: number) {
  ctx.fillStyle = f % 2 ? '#e0245e' : '#1d9bf0';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.round(h * 0.45)}px system-ui`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(f), w / 2, h / 2);
}

function useSprites() {
  return useMemo(
    () => ({
      bounce: drawSpriteSheet(SPEC, drawBounce),
      still: drawSpriteSheet({ ...SPEC, frameCount: 1, framesPerRow: 1, framesPerCol: 1 }, drawBounce),
      bleed: drawSpriteSheet(SPEC, drawBleed),
      bleedPadded: drawSpriteSheet(SPEC, drawBleed, { padded: true }),
    }),
    [],
  );
}

export default function StickerSpriteDemo() {
  const [tab, setTab] = useState<Tab>('play');
  const sprites = useSprites();
  return (
    <div className='page ss-demo'>
      <h1>Sticker động bằng sprite sheet</h1>
      <div className='toolbar' role='tablist'>
        {(
          [
            ['play', '1. Khi nào chạy, khi nào dừng'],
            ['bleed', '2. Thu nhỏ và viền padding'],
            ['webp', '3. Dò WebP động'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role='tab' aria-selected={tab === k} className={tab === k ? 'primary' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'play' && <PlayTab sprite={sprites.bounce} still={sprites.still} />}
      {tab === 'bleed' && <BleedTab plain={sprites.bleed} padded={sprites.bleedPadded} />}
      {tab === 'webp' && <WebPTab />}
    </div>
  );
}

// ---------------------------------------------------------------------------

type StopMode = 'loop-end' | 'immediate';

interface StickerProps {
  sprite: string;
  still: string;
  trigger: AnimationTrigger;
  stopMode: StopMode;
  animationTime?: number;
  scale?: number;
  label: string;
  onEvent?: (text: string) => void;
}

/**
 * Sticker kiểu bản gốc: ảnh tĩnh trước, tải sprite khi cần, mỗi sticker một interval.
 * Với 'load_and_hover' chỉ chạy khi sticker vào khung nhìn (bản gốc nghe sự kiện cuộn của khung chat).
 */
function Sticker({ sprite, still, trigger, stopMode, animationTime = DEFAULT_ANIMATION_TIME, scale = 1, label, onEvent }: StickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [running, setRunning] = useState(false);
  const hovered = useRef(false);
  const indexRef = useRef(0);
  const timer = useRef<number | null>(null);
  const mounted = useRef(true);

  const stop = () => {
    if (timer.current != null) clearInterval(timer.current);
    timer.current = null;
    indexRef.current = 0;
    setIndex(0);
    setRunning(false);
  };

  const tick = () => {
    const frameMs = SPEC.frameMs ?? DEFAULT_FRAME_MS;
    const i = indexRef.current;
    const done =
      stopMode === 'immediate'
        ? trigger !== 'animate_forever' && trigger !== 'click' && !hovered.current && i * frameMs > 0
        : shouldStop({ index: i, frameCount: SPEC.frameCount, frameMs, animationTime, trigger, hovered: hovered.current });
    if (done) {
      if (stopMode === 'immediate' && i % SPEC.frameCount !== 0) onEvent?.(`${label}: dừng ở frame ${i % SPEC.frameCount} (đứng hình giữa động tác)`);
      stop();
      return;
    }
    indexRef.current = i + 1;
    setIndex(i + 1);
  };

  const start = async () => {
    if (timer.current != null) return;
    if (!loaded) {
      try {
        await preloadImage(sprite); // chỉ đổi sang sprite khi đã tải xong, không nháy trắng
      } catch {
        return;
      }
      if (!mounted.current) return;
      setLoaded(true);
      onEvent?.(`${label}: sprite tải xong, bắt đầu chạy`);
    }
    if (timer.current != null) return;
    setRunning(true);
    timer.current = window.setInterval(tick, SPEC.frameMs);
  };

  useEffect(() => {
    mounted.current = true;
    if (trigger === 'animate_forever') void start();
    let io: IntersectionObserver | undefined;
    if (trigger === 'load_and_hover' && ref.current) {
      io = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            void start();
            io?.disconnect(); // bản gốc: chỉ tự chạy một lần khi cuộn tới
          }
        },
        { threshold: 0.6 },
      );
      io.observe(ref.current);
    }
    return () => {
      mounted.current = false;
      io?.disconnect();
      if (timer.current != null) clearInterval(timer.current);
      timer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger, stopMode]);

  const style = loaded && running ? { ...frameStyle(SPEC, index, scale), backgroundImage: `url(${sprite})` } : { width: SPEC.width * scale, height: SPEC.height * scale, backgroundImage: `url(${still})`, backgroundSize: '100% 100%' };

  const hoverable = trigger === 'hover' || trigger === 'load_and_hover';
  return (
    <div
      ref={ref}
      role='img'
      aria-label={label}
      tabIndex={0}
      className={`ss-sticker${running ? ' running' : ''}`}
      style={{ ...style, cursor: trigger === 'click' ? 'pointer' : 'default' }}
      onClick={trigger === 'click' ? () => (running ? stop() : void start()) : undefined}
      onMouseEnter={
        hoverable
          ? () => {
              hovered.current = true;
              void start();
            }
          : undefined
      }
      onMouseLeave={hoverable ? () => (hovered.current = false) : undefined}
      onFocus={() => {
        hovered.current = true;
        if (hoverable) void start();
      }}
      onBlur={() => (hovered.current = false)}
    />
  );
}

function PlayTab({ sprite, still }: { sprite: string; still: string }) {
  const [stopMode, setStopMode] = useState<StopMode>('loop-end');
  const [animationTime, setAnimationTime] = useState(2000);
  const { lines, add } = useLog(12);
  const triggers: Array<[AnimationTrigger, string]> = [
    ['click', 'click: bấm để chạy/dừng'],
    ['hover', 'hover: chạy khi rê chuột'],
    ['load_and_hover', 'load_and_hover: tự chạy khi cuộn tới'],
    ['animate_forever', 'animate_forever'],
  ];
  return (
    <section>
      <p className='hint'>
        Sprite 12 frame (4×3), 83ms mỗi frame. Rê chuột vào sticker "hover" rồi rút ra nhanh: bản gốc vẫn chạy nốt tới frame 0 rồi mới dừng. Chế độ "dừng ngay" cho thấy sticker đứng hình giữa động tác.
      </p>
      <div className='toolbar'>
        <label>
          Cách dừng{' '}
          <select value={stopMode} onChange={(e) => setStopMode(e.target.value as StopMode)}>
            <option value='loop-end'>Như bản gốc: chỉ dừng ở frame 0, sau animationTime</option>
            <option value='immediate'>Dừng ngay khi chuột rời đi</option>
          </select>
        </label>
        <label>
          animationTime{' '}
          <input type='range' min={0} max={5000} step={250} value={animationTime} onChange={(e) => setAnimationTime(Number(e.target.value))} /> {animationTime}ms
        </label>
      </div>
      <div className='ss-row'>
        {triggers.map(([t, text]) => (
          <figure key={`${t}-${stopMode}-${animationTime}`}>
            <Sticker sprite={sprite} still={still} trigger={t} stopMode={stopMode} animationTime={animationTime} label={t} onEvent={add} />
            <figcaption>{text}</figcaption>
          </figure>
        ))}
      </div>
      <p className='hint'>Cuộn xuống: các sticker "load_and_hover" bên dưới chỉ tải sprite và chạy khi vào khung nhìn, mỗi cái đúng một lần.</p>
      <div className='ss-scroll'>
        <div className='ss-spacer'>Cuộn trong khung này ↓</div>
        {[1, 2, 3].map((n) => (
          <figure key={`${n}-${stopMode}`}>
            <Sticker sprite={sprite} still={still} trigger='load_and_hover' stopMode={stopMode} animationTime={animationTime} label={`chat #${n}`} onEvent={add} />
            <figcaption>Tin nhắn sticker #{n}</figcaption>
          </figure>
        ))}
      </div>
      <Log lines={lines} />
    </section>
  );
}

function BleedTab({ plain, padded }: { plain: string; padded: string }) {
  const [scale, setScale] = useState(0.37);
  const [frame, setFrame] = useState(1);
  const plainStyle = frameStyle(SPEC, frame, scale, false);
  const paddedStyle = frameStyle(SPEC, frame, scale, true);
  return (
    <section>
      <p className='hint'>
        Frame tràn kín ô, hai màu xen kẽ. Khi <code>background-size</code> bị thu theo tỉ lệ lẻ, trình duyệt nội suy điểm ảnh ở mép ô và lấy luôn màu của frame bên cạnh. Sprite "padded" có viền trong suốt quanh mỗi frame nên phần bị lấy nhầm chỉ là khoảng trong suốt.
      </p>
      <div className='toolbar'>
        <label>
          Tỉ lệ <input type='range' min={0.2} max={1.5} step={0.01} value={scale} onChange={(e) => setScale(Number(e.target.value))} /> {scale.toFixed(2)}×
        </label>
        <label>
          Frame <input type='range' min={0} max={SPEC.frameCount - 1} value={frame} onChange={(e) => setFrame(Number(e.target.value))} /> {frame}
        </label>
      </div>
      <div className='ss-row ss-zoom'>
        <figure>
          <div className='ss-zoombox'>
            <div className='ss-plain' style={{ ...plainStyle, backgroundImage: `url(${plain})` }} />
          </div>
          <figcaption>Sprite thường: mép có viền màu của frame bên cạnh</figcaption>
        </figure>
        <figure>
          <div className='ss-zoombox'>
            <div className='ss-plain' style={{ ...paddedStyle, backgroundImage: `url(${padded})` }} />
          </div>
          <figcaption>Sprite padded (viền {SPEC.spritePadding}px ở bản 240px)</figcaption>
        </figure>
      </div>
      <p className='hint'>Hai ô được phóng to 4 lần bằng CSS <code>zoom</code> để nhìn rõ mép. Tỉ lệ tròn như 0.5× hay 1× thường không lem.</p>
    </section>
  );
}

function WebPTab() {
  const [result, setResult] = useState<string>('chưa kiểm tra');
  const [sync, setSync] = useState<string>('');
  const [ms, setMs] = useState<number | null>(null);
  const run = async () => {
    const t0 = performance.now();
    const r = isAnimatedWebPSupported();
    setSync(typeof r === 'boolean' ? 'trả lời ngay (đọc từ localStorage hoặc bộ nhớ)' : 'trả về Promise (đang giải mã ảnh thử)');
    const ok = await r;
    setMs(performance.now() - t0);
    setResult(ok ? 'có hỗ trợ WebP động' : 'không hỗ trợ');
  };
  return (
    <section>
      <p className='hint'>
        Tạo một <code>Image</code> từ ảnh WebP động 1×1 nhúng dạng data URI. Trình duyệt giải mã được thì <code>width === 1</code>. Kết quả ghi vào localStorage để lần sau hàm trả lời đồng bộ, không phải chờ.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={run}>
          Kiểm tra
        </button>
        <button
          onClick={() => {
            resetWebPCache();
            setResult('đã xoá kết quả nhớ');
            setSync('');
            setMs(null);
          }}
        >
          Xoá kết quả đã nhớ
        </button>
      </div>
      <div className='stats'>
        <Stat label='Kết quả' value={result} />
        <Stat label='Kiểu trả lời' value={sync || '–'} />
        <Stat label='Thời gian' value={ms == null ? '–' : `${ms.toFixed(1)}ms`} />
      </div>
    </section>
  );
}
