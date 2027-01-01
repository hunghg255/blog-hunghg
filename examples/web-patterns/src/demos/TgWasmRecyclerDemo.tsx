import { useEffect, useMemo, useRef, useState } from 'react';
import { WasmRecycler } from '../lib/tgWasmRecycler';
import { Stat } from './shared';
import './TgWasmRecyclerDemo.css';

const MB = 1024 * 1024;
const format = (bytes: number) => (bytes < MB ? `${Math.round(bytes / 1024)} KB` : `${(bytes / MB).toFixed(1)} MB`);

export default function TgWasmRecyclerDemo() {
  const pool = useMemo(() => new WasmRecycler({ idleMs: 2000, minHeap: 8 * MB, ratio: 4, awakeBudget: 48 * MB }), []);
  const handlesRef = useRef<number[]>([]);
  const [auto, setAuto] = useState(true);
  const [stats, setStats] = useState(() => pool.stats());
  const [history, setHistory] = useState<{ heap: number; awake: number }[]>([]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (auto) pool.maintain();
      const next = pool.stats();
      setStats(next);
      setHistory((current) => [...current, { heap: next.heapBytes, awake: next.awakeBytes }].slice(-60));
    }, 300);
    return () => clearInterval(timer);
  }, [auto, pool]);

  const openPanel = () => {
    for (let i = 0; i < 30; i++) {
      const handle = pool.create(MB);
      pool.use(handle);
      handlesRef.current.push(handle);
    }
    setStats(pool.stats());
  };
  const closePanel = () => {
    handlesRef.current.forEach((handle) => pool.destroy(handle));
    handlesRef.current = [];
    setStats(pool.stats());
  };
  const useSome = () => {
    handlesRef.current.slice(0, 3).forEach((handle) => pool.use(handle));
    setStats(pool.stats());
  };

  const top = Math.max(32 * MB, ...history.map((point) => point.heap));

  return (
    <div className='page tgwr'>
      <h1>Trả lại bộ nhớ WASM bằng cách thay instance</h1>
      <p className='hint'>
        Module WASM thật, mỗi món chiếm 1 MB. Mở bảng, đóng bảng, rồi nhìn cột xám: bộ nhớ vẫn bị giữ. Bật "tự dọn" thì sau 2 giây
        không dùng, instance được thay và cột xám tụt xuống.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={openPanel}>
          Mở bảng sticker (30 món)
        </button>
        <button onClick={useSome} disabled={!stats.items}>
          Dùng lại 3 món đầu
        </button>
        <button onClick={closePanel} disabled={!stats.items}>
          Đóng bảng (xoá hết)
        </button>
        <label className='switch'>
          <input type='checkbox' checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Tự dọn
        </label>
      </div>
      <div className='stats'>
        <Stat label='heap WASM' value={format(stats.heapBytes)} />
        <Stat label='đang thức' value={format(stats.awakeBytes)} />
        <Stat label='số món' value={stats.items} />
        <Stat label='lần thức dậy' value={stats.wakes} />
        <Stat label='lần thay instance' value={stats.recycles} />
      </div>
      <div className='tgwr-chart' role='img' aria-label='Heap và phần đang thức theo thời gian'>
        {history.map((point, i) => (
          <span key={i}>
            <i style={{ height: `${(point.heap / top) * 100}%` }} />
            <b style={{ height: `${(point.awake / top) * 100}%` }} />
          </span>
        ))}
      </div>
      <p className='muted'>
        <span className='tgwr-key heap' /> heap &nbsp; <span className='tgwr-key awake' /> đang thức
      </p>
    </div>
  );
}
