import { useEffect, useRef, useState } from 'react';
import { FallbackIntersectionObserver, normalizeThresholds, parseRootMargin } from '../lib/intersectionFallback';
import { Stat } from './shared';
import './IntersectionFallbackDemo.css';

const ITEMS = Array.from({ length: 8 }, (_, i) => i);
const THRESHOLDS: Record<string, number[]> = {
  '0': [0],
  '0, 0.5, 1': [0, 0.5, 1],
  '0 → 1 mỗi 0.1': Array.from({ length: 11 }, (_, i) => i / 10),
};

type Ratios = Record<number, number>;

export default function IntersectionFallbackDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [margin, setMargin] = useState('0px');
  const [marginError, setMarginError] = useState('');
  const [thKey, setThKey] = useState('0, 0.5, 1');
  const [hideThird, setHideThird] = useState(false);
  const [native, setNative] = useState<Ratios>({});
  const [fallback, setFallback] = useState<Ratios>({});
  const [counts, setCounts] = useState({ nativeEntries: 0, fallbackEntries: 0, checks: 0 });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    try {
      parseRootMargin(margin);
      setMarginError('');
    } catch (e) {
      setMarginError((e as Error).message);
      return;
    }
    const threshold = normalizeThresholds(THRESHOLDS[thKey]);
    const index = (el: Element) => Number((el as HTMLElement).dataset.i);
    setNative({});
    setFallback({});
    setCounts({ nativeEntries: 0, fallbackEntries: 0, checks: 0 });

    const io = new IntersectionObserver(
      (entries) => {
        setNative((prev) => {
          const next = { ...prev };
          for (const e of entries) next[index(e.target)] = e.isIntersecting ? e.intersectionRatio : -1;
          return next;
        });
        setCounts((c) => ({ ...c, nativeEntries: c.nativeEntries + entries.length }));
      },
      { root, rootMargin: margin, threshold },
    );
    const fb = new FallbackIntersectionObserver(
      (entries, obs) => {
        setFallback((prev) => {
          const next = { ...prev };
          for (const e of entries) next[index(e.target)] = e.isIntersecting ? e.intersectionRatio : -1;
          return next;
        });
        setCounts((c) => ({ ...c, fallbackEntries: c.fallbackEntries + entries.length, checks: obs.checks }));
      },
      { root, rootMargin: margin, threshold },
    );
    for (const el of itemRefs.current) {
      if (!el) continue;
      io.observe(el);
      fb.observe(el);
    }
    // Đếm cả những lần tính lại không sinh entry.
    const timer = setInterval(() => setCounts((c) => (c.checks === fb.checks ? c : { ...c, checks: fb.checks })), 300);
    return () => {
      io.disconnect();
      fb.disconnect();
      clearInterval(timer);
    };
  }, [margin, thKey]);

  const show = (v: number | undefined) => (v === undefined ? '…' : v < 0 ? 'ngoài' : v.toFixed(2));

  return (
    <div className='page iof-demo'>
      <h1>IntersectionObserver tự viết, đặt cạnh bản của trình duyệt</h1>
      <p className='hint'>
        Cuộn khung bên trái. Mỗi ô ghi tỉ lệ đang thấy theo bản gốc của trình duyệt và theo bản dự phòng (nghe scroll, resize, MutationObserver, gom
        bằng throttle 100 ms). Ô số 5 nằm trong một hộp overflow: hidden thấp hơn nó, nên tối đa chỉ thấy một nửa.
      </p>
      <div className='toolbar'>
        <label>
          rootMargin <input value={margin} onChange={(e) => setMargin(e.target.value)} size={14} />
        </label>
        <label>
          threshold{' '}
          <select value={thKey} onChange={(e) => setThKey(e.target.value)}>
            {Object.keys(THRESHOLDS).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={hideThird} onChange={(e) => setHideThird(e.target.checked)} /> ẩn ô số 3 (display: none)
        </label>
      </div>
      {marginError && <p className='iof-error'>{marginError}</p>}
      <div className='iof-layout'>
        <div ref={rootRef} className='iof-root' tabIndex={0} aria-label='Khung cuộn'>
          <div className='iof-spacer'>Cuộn xuống ↓</div>
          {ITEMS.map((i) => {
            const box = (
              <div
                key={i}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                data-i={i}
                className='iof-item'
                style={i === 3 && hideThird ? { display: 'none' } : undefined}
              >
                <b>Ô {i}</b>
                <span>trình duyệt: {show(native[i])}</span>
                <span>dự phòng: {show(fallback[i])}</span>
              </div>
            );
            return i === 5 ? (
              <div key={i} className='iof-clip'>
                {box}
              </div>
            ) : (
              box
            );
          })}
          <div className='iof-spacer'>Hết</div>
        </div>
        <div className='iof-side'>
          <div className='stats'>
            <Stat label='entry của trình duyệt' value={counts.nativeEntries} />
            <Stat label='entry của bản dự phòng' value={counts.fallbackEntries} />
            <Stat label='lần bản dự phòng tự tính lại' value={counts.checks} />
          </div>
          <p className='hint'>
            Bản dự phòng phải tự đo lại mỗi khi có scroll hay DOM đổi, kể cả khi không có gì vượt ngưỡng. Bản của trình duyệt làm việc đó ngoài luồng
            JavaScript. Hai bản có thể lệch nhau một chút trong 100 ms throttle. Ngay cả việc trang này cập nhật con số bên trên cũng làm DOM đổi, nên bản
            dự phòng lại đo thêm một lần: đó là cái giá của một MutationObserver theo dõi cả document.
          </p>
        </div>
      </div>
    </div>
  );
}
