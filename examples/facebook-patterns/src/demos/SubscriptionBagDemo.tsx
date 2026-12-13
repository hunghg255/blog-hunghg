import { useEffect, useRef, useState } from 'react';
import { SubscriptionBag, fitHeightToScreen, fromCleanup, listen } from '../lib/subscriptionBag';
import { Log, Stat, useLog } from './shared';

/** Đếm số listener, interval còn sống trên toàn demo. */
let live = 0;
const liveListeners = new Set<() => void>();
function bump(d: number) {
  live += d;
  liveListeners.forEach((f) => f());
}
function useLive() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    liveListeners.add(f);
    return () => {
      liveListeners.delete(f);
    };
  }, []);
  return live;
}

/** Một interval đếm nhịp, trả về Subscription (có cancel). */
function ticker(onTick: () => void) {
  const id = setInterval(onTick, 500);
  bump(1);
  let done = false;
  return {
    cancel() {
      if (done) return;
      done = true;
      clearInterval(id);
      bump(-1);
    },
  };
}

function LateLoaderArray({ log }: { log: (t: string, tone?: 'ok' | 'warn' | 'err' | 'muted') => void }) {
  // mảng thường; timeout cố ý không huỷ, như một lời gọi mạng không huỷ được
  const [ticks, setTicks] = useState(0);
  useEffect(() => {
    const arr: { cancel(): void }[] = [];
    let cleaned = false;
    setTimeout(() => {
      arr.push(ticker(() => setTicks((n) => n + 1)));
      if (cleaned) log('Dữ liệu về muộn: interval vào mảng sau khi mảng đã được duyệt để huỷ, không còn ai huỷ nó', 'err');
      else log('Dữ liệu về: interval được thêm vào mảng');
    }, 1200);
    return () => {
      cleaned = true;
      arr.forEach((s) => s.cancel());
    };
  }, [log]);
  return <div className='card'>Component đang hiện, nhịp nhận được: {ticks}</div>;
}

function LateLoaderBagNoAbort({ log }: { log: (t: string, tone?: 'ok' | 'warn' | 'err' | 'muted') => void }) {
  // timeout cũng không huỷ, để thấy túi tự huỷ thứ được thêm muộn
  const [ticks, setTicks] = useState(0);
  useEffect(() => {
    const bag = new SubscriptionBag();
    setTimeout(() => {
      const killed = bag.add(ticker(() => setTicks((n) => n + 1)));
      log(killed ? 'Dữ liệu về muộn: túi đã thả nên huỷ ngay interval vừa tạo' : 'Dữ liệu về: interval được giữ trong túi', killed ? 'ok' : undefined);
    }, 1200);
    return () => bag.release();
  }, [log]);
  return <div className='card'>Component đang hiện, nhịp nhận được: {ticks}</div>;
}

function FitMenu({ log }: { log: (t: string) => void }) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const [maxH, setMaxH] = useState<number | null>(null);
  const [subs, setSubs] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const bagRef = useRef<SubscriptionBag | null>(null);

  const measure = () => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const h = fitHeightToScreen(top, window.scrollY, window.innerHeight);
    setMaxH(h);
    log(`Đo lại: đỉnh menu ${Math.round(top)}px, cao tối đa ${Math.round(h)}px`);
  };

  // enable khi mở, disable khi đóng: mọi đăng ký vào một túi
  useEffect(() => {
    if (!open) return;
    const bag = new SubscriptionBag();
    bagRef.current = bag;
    let timer = 0;
    bag.add(
      listen(window, 'resize', () => {
        clearTimeout(timer);
        timer = window.setTimeout(measure, 100);
      }),
      listen(window, 'scroll', measure),
      fromCleanup(() => clearTimeout(timer)),
    );
    bump(2);
    bag.add(fromCleanup(() => bump(-2)));
    setSubs(bag.size);
    measure();
    return () => {
      bag.release();
      bagRef.current = null;
      setSubs(0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open) measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shift]);

  return (
    <div>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => setOpen((o) => !o)}>
          {open ? 'Đóng menu' : 'Mở menu'}
        </button>
        <button className='btn' disabled={!open} onClick={() => setShift((s) => s + 60)}>
          Dời menu xuống 60px
        </button>
        <button className='btn' disabled={!open} onClick={() => setShift(0)}>
          Đưa lên lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Thứ trong túi' value={subs} />
        <Stat label='Cao tối đa' value={open && maxH != null ? `${Math.round(maxH)}px` : '—'} />
      </div>
      <div style={{ height: shift }} />
      {open && (
        <div ref={ref} className='card' style={{ maxHeight: maxH ?? undefined, overflowY: 'auto', width: 260 }}>
          {Array.from({ length: 60 }, (_, i) => (
            <div key={i} style={{ padding: '4px 0' }}>
              Mục menu {i + 1}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SubscriptionBagDemo() {
  const n = useLive();
  const { lines, add } = useLog();
  const [mode, setMode] = useState<'bag' | 'array'>('array');
  const [shown, setShown] = useState(false);
  const [legacy, setLegacy] = useState(false);

  const tryReleaseOne = () => {
    const bag = new SubscriptionBag({ legacyEmptyMeansReleased: legacy });
    const a = ticker(() => {});
    bag.add(a);
    bag.releaseOne(a);
    const b = ticker(() => {});
    const killed = bag.add(b);
    add(
      killed ? 'releaseOne bỏ thứ cuối cùng, túi bị coi như đã thả: thứ thêm sau bị huỷ ngay' : 'releaseOne bỏ thứ cuối cùng, túi vẫn mở: thứ thêm sau được giữ',
      killed ? 'warn' : 'ok',
    );
    bag.release();
  };

  return (
    <div className='page'>
      <p className='hint'>
        Bên trái: một component nhận dữ liệu sau 1,2 giây rồi mới đăng ký nghe cập nhật. Bấm hiện rồi ẩn ngay trong 1 giây. Với mảng thường, interval tạo sau khi component đã gỡ
        không còn ai huỷ, số "đang sống" tăng mãi. Với túi, thứ thêm sau khi túi đã thả bị huỷ ngay. Bên phải: menu dài tự giới hạn chiều cao tới đáy khung, các đăng ký nằm chung
        một túi và được thả khi đóng.
      </p>
      <div className='stats'>
        <Stat label='Listener, interval đang sống' value={n} />
      </div>
      <div className='split'>
        <div>
          <div className='toolbar'>
            <label className='switch'>
              <input type='radio' checked={mode === 'array'} onChange={() => setMode('array')} disabled={shown} /> Mảng thường
            </label>
            <label className='switch'>
              <input type='radio' checked={mode === 'bag'} onChange={() => setMode('bag')} disabled={shown} /> Túi huỷ đăng ký
            </label>
            <button className='btn primary' onClick={() => setShown((s) => !s)}>
              {shown ? 'Ẩn component' : 'Hiện component'}
            </button>
          </div>
          {shown && (mode === 'bag' ? <LateLoaderBagNoAbort log={add} /> : <LateLoaderArray log={add} />)}
          <div className='toolbar'>
            <label className='switch'>
              <input type='checkbox' checked={legacy} onChange={(e) => setLegacy(e.target.checked)} /> releaseOne kiểu bản gốc
            </label>
            <button className='btn' onClick={tryReleaseOne}>
              Thêm, releaseOne, thêm tiếp
            </button>
          </div>
          <Log lines={lines} />
        </div>
        <FitMenu log={(t) => add(t, 'muted')} />
      </div>
    </div>
  );
}
