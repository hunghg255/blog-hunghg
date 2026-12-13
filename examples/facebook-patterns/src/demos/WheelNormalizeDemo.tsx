import { useEffect, useMemo, useRef, useState } from 'react';
import { createWheelBatcher, normalizeWheel, normalizeWheelLegacy, SAMPLE_EVENTS, snapshotWheel, type NormalizedWheel, type WheelLike } from '../lib/wheelNormalize';
import { Log, Stat, useLog } from './shared';
import './WheelNormalizeDemo.css';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const same = (a: NormalizedWheel, b: NormalizedWheel) => a.spinX === b.spinX && a.spinY === b.spinY && a.pixelX === b.pixelX && a.pixelY === b.pixelY;

function Result({ n, diff }: { n: NormalizedWheel; diff?: boolean }) {
  return (
    <code className={diff ? 'wn-diff' : undefined}>
      spin {fmt(n.spinX)}, {fmt(n.spinY)} · pixel {fmt(n.pixelX)}, {fmt(n.pixelY)}
    </code>
  );
}

function RawFields({ ev }: { ev: WheelLike }) {
  return <code className='wn-raw'>{Object.entries(ev).map(([k, v]) => `${k}=${fmt(v as number)}`).join('  ')}</code>;
}

export default function WheelNormalizeDemo() {
  const [tab, setTab] = useState<'compare' | 'live' | 'batch'>('compare');
  return (
    <div className='page wn-demo'>
      <h1>Chuẩn hoá cuộn chuột</h1>
      <p className='hint'>Ba đời sự kiện cuộn (DOMMouseScroll, mousewheel, wheel) báo lượng cuộn theo ba đơn vị và hai chiều dấu khác nhau. normalizeWheel gom về một dạng: spin (số nấc) và pixel.</p>
      <div className='toolbar'>
        <button className={tab === 'compare' ? 'primary' : ''} onClick={() => setTab('compare')}>
          Sự kiện mẫu
        </button>
        <button className={tab === 'live' ? 'primary' : ''} onClick={() => setTab('live')}>
          Cuộn thật trên máy bạn
        </button>
        <button className={tab === 'batch' ? 'primary' : ''} onClick={() => setTab('batch')}>
          Gom theo khung hình
        </button>
      </div>
      {tab === 'compare' && <CompareTab />}
      {tab === 'live' && <LiveTab />}
      {tab === 'batch' && <BatchTab />}
    </div>
  );
}

function CompareTab() {
  const [lineHeight, setLineHeight] = useState(20);
  const [pageHeight, setPageHeight] = useState(600);
  return (
    <>
      <p className='hint'>Cột giữa là logic gốc, cột phải là bản sửa (dấu spin bằng Math.sign, dòng và trang lấy kích thước thật). Ô tô đỏ là chỗ hai bản khác nhau.</p>
      <div className='toolbar'>
        <label>
          Chiều cao dòng thật{' '}
          <input type='number' value={lineHeight} min={8} max={80} onChange={(e) => setLineHeight(+e.target.value)} /> px
        </label>
        <label>
          Chiều cao trang thật{' '}
          <input type='number' value={pageHeight} min={100} max={2000} step={50} onChange={(e) => setPageHeight(+e.target.value)} /> px
        </label>
      </div>
      <table className='wn-table'>
        <thead>
          <tr>
            <th>Sự kiện</th>
            <th>Bản gốc</th>
            <th>Bản sửa</th>
          </tr>
        </thead>
        <tbody>
          {SAMPLE_EVENTS.map((s) => {
            const a = normalizeWheelLegacy(s.ev);
            const b = normalizeWheel(s.ev, { lineHeight, pageHeight });
            const diff = !same(a, b);
            return (
              <tr key={s.id}>
                <td>
                  <div>{s.label}</div>
                  <RawFields ev={s.ev} />
                </td>
                <td>
                  <Result n={a} diff={diff} />
                </td>
                <td>
                  <Result n={b} diff={diff} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function LiveTab() {
  const box = useRef<HTMLDivElement>(null);
  const [last, setLast] = useState<{ raw: WheelLike; a: NormalizedWheel; b: NormalizedWheel } | null>(null);
  const [count, setCount] = useState(0);
  const [mismatch, setMismatch] = useState(0);
  useEffect(() => {
    const el = box.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const raw = snapshotWheel(e);
      const a = normalizeWheelLegacy(raw);
      const b = normalizeWheel(raw);
      setLast({ raw, a, b });
      setCount((n) => n + 1);
      if (Math.sign(a.spinY) !== Math.sign(b.spinY) || Math.sign(a.spinX) !== Math.sign(b.spinX)) setMismatch((n) => n + 1);
    };
    // passive: false thì mới preventDefault được (mặc định wheel trên window/document là passive).
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  return (
    <>
      <div className='wn-pad' ref={box}>
        Đặt chuột hoặc hai ngón tay trên trackpad vào đây rồi cuộn
      </div>
      <div className='stats'>
        <Stat label='Sự kiện đã nhận' value={count} />
        <Stat label='Lần spin hai bản ngược dấu' value={mismatch} />
      </div>
      {last && (
        <div className='wn-live'>
          <div>
            Trường thô: <RawFields ev={last.raw} />
          </div>
          <div>
            Bản gốc: <Result n={last.a} />
          </div>
          <div>
            Bản sửa: <Result n={last.b} />
          </div>
        </div>
      )}
      <p className='hint'>Trên trackpad, cuộn thật chậm: nếu trình duyệt của bạn làm tròn wheelDelta về 0 thì bộ đếm ngược dấu sẽ tăng.</p>
    </>
  );
}

const ITEMS = Array.from({ length: 60 }, (_, i) => `Tin nhắn số ${i + 1}`);

function BatchTab() {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pos = useRef(0);
  const [batching, setBatching] = useState(true);
  const [edgeRelease, setEdgeRelease] = useState(true);
  const [stats, setStats] = useState({ events: 0, handled: 0, flushes: 0 });
  const { lines, add } = useLog(10);
  const opts = useRef({ batching, edgeRelease });
  opts.current = { batching, edgeRelease };

  const max = () => (content.current && viewport.current ? content.current.scrollHeight - viewport.current.clientHeight : 0);
  const apply = (dy: number) => {
    pos.current = Math.max(0, Math.min(max(), pos.current + dy));
    if (content.current) content.current.style.transform = `translateY(${-pos.current}px)`;
  };

  const batcher = useMemo(
    () =>
      createWheelBatcher({
        shouldHandleX: () => false,
        // Chạm mép thì không xử lý nữa: sự kiện đi tiếp, trang ngoài cuộn được.
        shouldHandleY: (dy) => {
          if (!opts.current.edgeRelease) return true;
          if (dy === 0) return false;
          return dy < 0 ? pos.current > 0 : pos.current < max();
        },
        onWheel: (_dx, dy) => apply(dy),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    const el = viewport.current!;
    let direct = { events: 0 };
    const onWheel = (e: WheelEvent) => {
      if (opts.current.batching) batcher.onWheel(e);
      else {
        direct.events++;
        e.preventDefault();
        apply(normalizeWheelLegacy(snapshotWheel(e)).pixelY); // mỗi sự kiện một lần đổi DOM
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    const t = setInterval(() => {
      setStats(opts.current.batching ? { ...batcher.stats } : { events: direct.events, handled: direct.events, flushes: direct.events });
    }, 250);
    return () => {
      el.removeEventListener('wheel', onWheel);
      clearInterval(t);
      direct = { events: 0 };
    };
  }, [batcher]);

  useEffect(() => {
    add(batching ? 'Bật gom: nhiều sự kiện, một lần cập nhật mỗi khung hình' : 'Tắt gom: mỗi sự kiện cập nhật DOM ngay', 'muted');
  }, [batching, add]);

  return (
    <>
      <p className='hint'>Một vùng cuộn tự vẽ (dùng transform) đặt trong trang. Thử cuộn nhanh bằng trackpad rồi so số sự kiện với số lần cập nhật.</p>
      <div className='toolbar'>
        <label>
          <input type='checkbox' checked={batching} onChange={(e) => setBatching(e.target.checked)} /> Gom delta theo requestAnimationFrame
        </label>
        <label>
          <input type='checkbox' checked={edgeRelease} onChange={(e) => setEdgeRelease(e.target.checked)} /> Chạm mép thì nhả cho trang cuộn
        </label>
      </div>
      <div className='wn-scroller' ref={viewport}>
        <div ref={content}>
          {ITEMS.map((t) => (
            <div key={t} className='wn-item'>
              {t}
            </div>
          ))}
        </div>
      </div>
      <div className='stats'>
        <Stat label='Sự kiện wheel' value={stats.events} />
        <Stat label='Sự kiện đã chặn (preventDefault)' value={stats.handled} />
        <Stat label='Lần cập nhật vị trí' value={stats.flushes} />
      </div>
      <Log lines={lines} />
    </>
  );
}
