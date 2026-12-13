import { useEffect, useRef, useState } from 'react';
import { createWritableQueue, type WritableQueue } from '../lib/writableQueue';
import { Log, Stat, sleep, useLog } from './shared';
import './StreamBackpressureDemo.css';

interface Snapshot {
  queued: number;
  desired: number | null;
  state: string;
  written: number;
  produced: number;
  peak: number;
  inFlight: boolean;
}

const EMPTY: Snapshot = { queued: 0, desired: null, state: 'chưa chạy', written: 0, produced: 0, peak: 0, inFlight: false };

export default function StreamBackpressureDemo() {
  const { lines, add, clear } = useLog(40);
  const [hwm, setHwm] = useState(4);
  const [sinkMs, setSinkMs] = useState(250);
  const [respect, setRespect] = useState(true);
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const run = useRef(0);
  const live = useRef<{ q: WritableQueue<number>; failNext: boolean } | null>(null);
  const sinkRef = useRef(sinkMs);
  sinkRef.current = sinkMs;

  useEffect(() => () => void (run.current++), []);

  const start = async () => {
    const id = ++run.current;
    clear();
    const stats = { written: 0, produced: 0, peak: 0, inFlight: false };
    const ctl = { failNext: false } as { q: WritableQueue<number>; failNext: boolean };
    const q = createWritableQueue<number>(
      {
        async write(n) {
          stats.inFlight = true;
          await sleep(sinkRef.current);
          stats.inFlight = false;
          if (ctl.failNext) throw new Error(`Đĩa đầy khi ghi khối ${n}`);
          stats.written++;
        },
        async close() {
          add('Sink đóng: mọi khối trước close đã ghi xong', 'ok');
        },
      },
      { highWaterMark: hwm },
      (e) => {
        if (e.type === 'backpressure') add(`desiredSize = ${e.desiredSize}: báo "chậm lại", ready chuyển sang treo`, 'warn');
        if (e.type === 'relief') add(`desiredSize = ${e.desiredSize}: hết áp lực, ready xong`, 'ok');
        if (e.type === 'errored') add(`Hàng đợi lỗi: ${e.detail}. Mọi lần ghi đang chờ bị từ chối`, 'err');
      },
    );
    ctl.q = q;
    live.current = ctl;
    const tickUI = () => {
      if (run.current !== id) return;
      stats.peak = Math.max(stats.peak, q.queued);
      setSnap({ queued: q.queued, desired: q.desiredSize, state: q.state, ...stats });
    };
    const timer = setInterval(tickUI, 50);
    add(`Bắt đầu: nhà sản xuất tạo khối mỗi 40 ms, sink ghi mất ${sinkRef.current} ms mỗi khối, highWaterMark ${hwm}`);
    try {
      for (let n = 1; n <= 40 && run.current === id; n++) {
        if (respect) await q.ready;
        if (q.state !== 'writable' && q.state !== 'starting') break;
        stats.produced++;
        q.write(n).catch(() => {});
        await sleep(40);
      }
      if (run.current === id && (q.state === 'writable' || q.state === 'starting')) {
        await q.close().catch(() => {});
      }
    } catch (e) {
      add(`Nhà sản xuất dừng: ${String(e)}`, 'err');
    } finally {
      tickUI();
      clearInterval(timer);
    }
  };

  const fail = () => {
    if (live.current) live.current.failNext = true;
  };

  const abort = () => {
    void live.current?.q.abort(new Error('Người dùng huỷ'));
    run.current++;
  };

  const barMax = Math.max(hwm * 3, 12);

  return (
    <div className='page sbd-demo'>
      <p className='hint'>
        Nhà sản xuất nhanh hơn sink. Có chờ <code>ready</code> thì hàng đợi đứng quanh highWaterMark; bơm không chờ thì hàng đợi phình lên tới hết dữ liệu.
      </p>
      <div className='toolbar'>
        <label>
          highWaterMark{' '}
          <select value={hwm} onChange={(e) => setHwm(+e.target.value)}>
            <option value={0}>0</option>
            <option value={1}>1</option>
            <option value={4}>4</option>
            <option value={10}>10</option>
          </select>
        </label>
        <label>
          Sink ghi mất{' '}
          <select value={sinkMs} onChange={(e) => setSinkMs(+e.target.value)}>
            <option value={60}>60 ms</option>
            <option value={250}>250 ms</option>
            <option value={600}>600 ms</option>
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={respect} onChange={(e) => setRespect(e.target.checked)} />
          Chờ ready trước mỗi lần ghi
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={start}>
          Chạy 40 khối
        </button>
        <button className='btn' onClick={fail}>
          Cho lần ghi tới bị lỗi
        </button>
        <button className='btn' onClick={abort}>
          Huỷ
        </button>
      </div>
      <div className='stats'>
        <Stat label='đang chờ trong hàng' value={snap.queued} />
        <Stat label='desiredSize' value={snap.desired === null ? 'null' : snap.desired} />
        <Stat label='đã tạo / đã ghi' value={`${snap.produced} / ${snap.written}`} />
        <Stat label='hàng đợi dài nhất' value={snap.peak} />
        <Stat label='trạng thái' value={snap.state} />
      </div>
      <div className='sbd-bar' aria-hidden>
        <span className={snap.queued > hwm ? 'over' : ''} style={{ width: `${Math.min(100, (snap.queued / barMax) * 100)}%` }} />
        <i style={{ left: `${Math.min(100, (hwm / barMax) * 100)}%` }} title='highWaterMark' />
      </div>
      <p className='hint'>Vạch dọc là highWaterMark. Mỗi lúc chỉ có một lần ghi chạy ({snap.inFlight ? 'đang ghi' : 'rảnh'}).</p>
      <Log lines={lines} />
    </div>
  );
}
