import { useEffect, useRef, useState } from 'react';
import { OnVisibleRegistry, type Watch, type WatchOptions } from '../lib/onVisible';
import { Log, Stat, sleep, useLog } from './shared';

interface Target {
  index: number;
  label: string;
  options: WatchOptions;
}

const TARGETS: Target[] = [
  { index: 1, label: 'mục 1 (thấy ngay khi mở)', options: {} },
  { index: 14, label: 'mục 14, chế độ thường', options: {} },
  { index: 16, label: 'mục 16, strict', options: { strict: true } },
  { index: 22, label: 'mục 22, inverse (gọi khi KHÔNG thấy)', options: { inverse: true, buffer: 0 } },
];

export default function OnVisibleDemo() {
  const box = useRef<HTMLDivElement>(null);
  const items = useRef(new Map<number, HTMLDivElement>());
  const reg = useRef<OnVisibleRegistry | null>(null);
  const watches = useRef(new Map<number, Watch>());
  const [count, setCount] = useState(30);
  const [buffer, setBuffer] = useState(100);
  const [faithful, setFaithful] = useState(true);
  const [fired, setFired] = useState<number[]>([]);
  const [waiting, setWaiting] = useState(0);
  const [listening, setListening] = useState(false);
  const [autoPager, setAutoPager] = useState(false);
  const autoPagerRef = useRef(autoPager);
  autoPagerRef.current = autoPager;
  const { lines, add, clear } = useLog(14);
  const bufferRef = useRef(buffer);
  bufferRef.current = buffer;

  // dựng lại registry khi đổi chế độ sửa lỗi
  useEffect(() => {
    const el = box.current!;
    const ids = new Map<number, number>(); // id của watch → chỉ số mục
    const r = new OnVisibleRegistry({
      measure: (id) => {
        const node = items.current.get(ids.get(id)!);
        return node ? { top: node.offsetTop, height: node.offsetHeight } : null;
      },
      viewport: () => ({ scrollY: el.scrollTop, height: el.clientHeight, topInset: 0 }),
      faithful,
      onFirst: () => add('gắn bộ lắng nghe cuộn', 'muted'),
      onEmpty: () => add('danh sách rỗng: gỡ bộ lắng nghe cuộn', 'muted'),
    });
    reg.current = r;
    watches.current.clear();
    setFired([]);
    clear();
    const watchTarget = (t: Target) => {
      const w = r.watch(
        (first) => {
          add(`${t.label}: gọi hàm, lần đo đầu = ${first}`, first ? 'ok' : 'warn');
          setFired((f) => [...f, t.index]);
        },
        { ...t.options, buffer: t.options.buffer ?? bufferRef.current },
      );
      ids.set(w.id, t.index);
      watches.current.set(t.index, w);
    };
    TARGETS.forEach(watchTarget);
    // mốc cuối danh sách: tới hoặc qua thì "tải" 0,8 giây, thêm 10 mục, rồi chờ lại
    let alive = true;
    const sentinel = r.watch(
      async () => {
        add('mốc cuối: đang tải thêm 10 mục…', 'muted');
        await sleep(800);
        if (!alive) return;
        setCount((c) => c + 10);
        sentinel.reset();
        add(r.listening ? 'tải xong, chờ mốc cuối lại' : 'tải xong, nhưng không còn bộ lắng nghe cuộn', r.listening ? 'muted' : 'err');
        sync();
      },
      { buffer: 50 },
    );
    ids.set(sentinel.id, -1);
    let raf = 0;
    const sync = () => {
      setWaiting(r.size);
      setListening(r.listening);
    };
    const run = () => {
      r.check();
      sync();
    };
    const onScroll = () => {
      // như AutoPager: tự lắng nghe cuộn và reset mốc mỗi lần, khỏi phụ thuộc bộ lắng nghe chung
      if (autoPagerRef.current) sentinel.reset();
      else if (!r.listening) return; // bộ lắng nghe đã bị gỡ: cuộn không kích hoạt gì
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(run);
    };
    el.addEventListener('scroll', onScroll);
    raf = requestAnimationFrame(run);
    return () => {
      alive = false;
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [faithful, add, clear]);

  // reset ở bản gốc tự chạy đúng một lượt kiểm tra
  const check = () =>
    requestAnimationFrame(() => {
      reg.current?.check();
      setWaiting(reg.current?.size ?? 0);
      setListening(reg.current?.listening ?? false);
    });
  const resetFirst = () => {
    const w = watches.current.get(1);
    if (!w) return;
    w.reset();
    setFired((f) => f.filter((x) => x !== 1));
    check();
  };
  const dropTargets = () => {
    watches.current.forEach((w) => w.remove());
    add('đã gỡ 4 mục theo dõi, chỉ còn mốc cuối', 'muted');
    check();
  };
  const jump = (to: 'top' | 'bottom') => {
    const el = box.current!;
    el.scrollTop = to === 'top' ? 0 : el.scrollHeight;
  };

  return (
    <div className='page'>
      <p className='hint'>
        Khung bên dưới là "trang". Bấm "Nhảy xuống cuối" để vượt qua mục 14 và 16 trong một lần: chế độ thường vẫn gọi vì mục đã ở phía trên mép dưới, còn strict thì không. Mục 22 kiểu inverse
        gọi ngay vì lúc đầu nó chưa thấy. Khi mọi mục đã gọi (hoặc bấm "Chỉ giữ mốc cuối"), cuộn tiếp trong lúc mốc cuối đang "tải": danh sách rỗng, bộ lắng nghe bị gỡ, và lúc mốc reset thì không ai gắn lại, nên trang thôi
        tải thêm. Bật "Reset mốc mỗi lần cuộn" hoặc "Sửa" để thấy hai cách thoát.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => jump('bottom')}>
          Nhảy xuống cuối
        </button>
        <button className='btn' onClick={() => jump('top')}>
          Lên đầu
        </button>
        <button className='btn' onClick={dropTargets}>
          Chỉ giữ mốc cuối
        </button>
        <button className='btn' onClick={resetFirst}>
          Chờ lại mục 1
        </button>
        <label className='switch'>
          <input type='checkbox' checked={autoPager} onChange={(e) => setAutoPager(e.target.checked)} /> Reset mốc mỗi lần cuộn (như AutoPager)
        </label>
        <label className='switch'>
          <input type='checkbox' checked={!faithful} onChange={(e) => setFaithful(!e.target.checked)} /> Sửa cờ lần đo đầu
        </label>
        <label>
          buffer {buffer}px <input type='range' min={0} max={400} step={50} value={buffer} onChange={(e) => setBuffer(Number(e.target.value))} />
        </label>
      </div>
      <div className='stats'>
        <Stat label='Mục trên trang' value={count} />
        <Stat label='Đang chờ' value={waiting} />
        <Stat label='Đã gọi' value={fired.length} />
        <Stat label='Bộ lắng nghe' value={listening ? 'đang gắn' : 'đã gỡ'} />
      </div>
      <div ref={box} style={{ height: 260, overflow: 'auto', position: 'relative', border: '1px solid rgba(127,127,127,.4)', borderRadius: 8 }}>
        {Array.from({ length: count }, (_, i) => {
          const t = TARGETS.find((x) => x.index === i);
          return (
            <div
              key={i}
              ref={(n) => {
                if (n) items.current.set(i, n);
                else items.current.delete(i);
              }}
              style={{
                height: 44,
                margin: 6,
                padding: '0 10px',
                display: 'flex',
                alignItems: 'center',
                borderRadius: 6,
                background: t ? (fired.includes(i) ? 'rgba(52,168,83,.3)' : 'rgba(66,133,244,.25)') : 'rgba(127,127,127,.12)',
              }}
            >
              {t ? t.label : `mục ${i}`}
            </div>
          );
        })}
      </div>
      <p className='muted'>buffer mới áp dụng khi bật/tắt "Sửa cờ" (registry được dựng lại).</p>
      <Log lines={lines} />
    </div>
  );
}
