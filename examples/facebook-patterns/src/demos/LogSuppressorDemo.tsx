import { useEffect, useMemo, useRef, useState } from 'react';
import { withSuppression, type LogRecord } from '../lib/logSuppressor';
import { Log, Stat, useLog } from './shared';
import './LogSuppressorDemo.css';

export default function LogSuppressorDemo() {
  const [maxPerSecond, setMax] = useState(10);
  const [minPeriodSec, setMinPeriod] = useState(1);
  const [resetPeriodSec, setReset] = useState(3);
  const [counts, setCounts] = useState({ calls: 0, written: 0, passed: 0 });
  const [, force] = useState(0);
  const { lines, add, clear } = useLog(60);
  const addRef = useRef(add);
  addRef.current = add;
  const countsRef = useRef({ calls: 0, written: 0, passed: 0 });
  const timers = useRef<ReturnType<typeof setInterval>[]>([]);

  const logger = useMemo(() => {
    const write = (rec: LogRecord) => {
      countsRef.current.written++;
      if (rec.key === 'log_throttled') addRef.current(`⚠ chặn "${rec.data?.original}" (${rec.data?.avgPerSecond} lần/giây)`, 'warn');
      else if (rec.key === 'log_unthrottled') addRef.current(`✓ thả "${rec.data?.original}", đã bỏ ${rec.data?.dropped} lần`, 'ok');
      else {
        countsRef.current.passed++;
        addRef.current(`ghi ${rec.key}`, 'muted');
      }
    };
    return withSuppression(write, { maxPerSecond, minPeriodSec, resetPeriodSec });
  }, [maxPerSecond, minPeriodSec, resetPeriodSec]);

  useEffect(() => {
    logger.start();
    const id = setInterval(() => {
      setCounts({ ...countsRef.current });
      force((x) => x + 1);
    }, 200);
    return () => {
      logger.stop();
      clearInterval(id);
    };
  }, [logger]);

  useEffect(() => () => timers.current.forEach(clearInterval), []);

  function emit(key: string, perSecond: number, seconds: number) {
    let n = 0;
    const total = perSecond * seconds;
    const id = setInterval(() => {
      // trình duyệt kẹp setInterval ở ~4ms, nên gửi theo lô mỗi 50ms
      const batch = Math.max(1, Math.round(perSecond / 20));
      for (let i = 0; i < batch && n < total; i++, n++) {
        countsRef.current.calls++;
        logger.log({ key });
      }
      if (n >= total) clearInterval(id);
    }, 50);
    timers.current.push(id);
  }

  const snap = logger.suppressor.snapshot();
  const dropped = counts.calls - counts.passed;

  return (
    <div className='page ls-demo'>
      <h1>Chặn bão log</h1>
      <p className='hint'>
        Mỗi sự kiện có tốc độ trung bình kể từ lần đầu. Quan sát quá {minPeriodSec} giây mà vẫn trên {maxPerSecond} lần/giây thì chặn, chỉ ghi một dòng cảnh báo. Cứ {resetPeriodSec} giây một vòng quét thả các sự kiện đã im lặng.
      </p>
      <div className='toolbar'>
        <label>
          Tối đa{' '}
          <select value={maxPerSecond} onChange={(e) => setMax(+e.target.value)}>
            {[5, 10, 50].map((v) => (
              <option key={v} value={v}>
                {v}/giây
              </option>
            ))}
          </select>
        </label>
        <label>
          Quan sát tối thiểu{' '}
          <select value={minPeriodSec} onChange={(e) => setMinPeriod(+e.target.value)}>
            {[0.5, 1, 2].map((v) => (
              <option key={v} value={v}>
                {v} giây
              </option>
            ))}
          </select>
        </label>
        <label>
          Quét mỗi{' '}
          <select value={resetPeriodSec} onChange={(e) => setReset(+e.target.value)}>
            {[1, 3, 5].map((v) => (
              <option key={v} value={v}>
                {v} giây
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => emit('scroll', 100, 3)}>
          Bão: scroll 100 lần/giây × 3 giây
        </button>
        <button className='btn' onClick={() => emit('click', 2, 5)}>
          click 2 lần/giây × 5 giây
        </button>
        <button className='btn' onClick={() => emit('resize', 30, 1)}>
          resize 30 lần/giây × 1 giây
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='lời gọi log' value={counts.calls} />
        <Stat label='dòng thật sự ghi' value={counts.written} />
        <Stat label='đã bỏ' value={Math.max(0, dropped)} />
      </div>
      <div className='split'>
        <div>
          <table className='ls-table'>
            <thead>
              <tr>
                <th>Sự kiện</th>
                <th>Số lần</th>
                <th>Tốc độ TB</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {snap.length === 0 && (
                <tr>
                  <td colSpan={4} className='muted'>
                    chưa có sự kiện nào đang được theo dõi
                  </td>
                </tr>
              )}
              {snap.map((s) => (
                <tr key={s.key} className={s.throttled ? 'ls-throttled' : undefined}>
                  <td>{s.key}</td>
                  <td>{s.count}</td>
                  <td>{s.rate.toFixed(1)}/giây</td>
                  <td>{s.throttled ? `đang chặn (bỏ ${s.dropped})` : 'cho qua'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className='hint'>Để ý: trong giây đầu của cơn bão, mọi lần gọi đều được ghi, vì chưa đủ thời gian quan sát. Đó là cái giá của việc không chặn nhầm một cú bấm đôi.</p>
        </div>
        <div className='sticky'>
          <Log lines={lines} />
        </div>
      </div>
    </div>
  );
}
