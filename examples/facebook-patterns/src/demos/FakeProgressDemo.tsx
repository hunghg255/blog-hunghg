import { useEffect, useRef, useState } from 'react';
import { fakeProgressAt, formatFileSize, formatFileSizeLegacy, startFakeProgress, type FakeProgressHandle } from '../lib/fakeProgress';
import { Log, Stat, useLog } from './shared';
import './FakeProgressDemo.css';

const SIZES = [0, 0.5, 1023, 1536, 1023.999 * 1024, 5.5 * 1024 ** 3, 1024 ** 7];

function legacy(n: number) {
  try {
    return formatFileSizeLegacy(n) ?? 'null';
  } catch (e) {
    return `${(e as Error).name}`;
  }
}

export default function FakeProgressDemo() {
  const { lines, add, clear } = useLog(30);
  const [expected, setExpected] = useState(4);
  const [actual, setActual] = useState(6);
  const [clock, setClock] = useState<'wall' | 'scheduled'>('wall');
  const [p, setP] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const handle = useRef<FakeProgressHandle | null>(null);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      handle.current?.stop();
      clearTimeout(doneTimer.current);
    },
    [],
  );

  function start() {
    handle.current?.stop();
    clearTimeout(doneTimer.current);
    setP(0);
    setElapsed(0);
    setRunning(true);
    const h = startFakeProgress({
      expectedSec: expected,
      clock,
      onProgress: (v, ms) => {
        setP(v);
        setElapsed(ms);
      },
    });
    handle.current = h;
    add(`bắt đầu: dự kiến ${expected} giây, việc thật mất ${actual} giây`, 'muted');
    doneTimer.current = setTimeout(() => {
      h.complete();
      setRunning(false);
      add(`việc thật xong: thanh nhảy lên 100%`, 'ok');
    }, actual * 1000);
  }

  function stop() {
    handle.current?.stop();
    clearTimeout(doneTimer.current);
    setRunning(false);
    add('dừng giữa chừng', 'warn');
  }

  // Đường cong cho thời gian dự kiến hiện tại, vẽ tới 4 lần T.
  const W = 320;
  const H = 120;
  const pts = Array.from({ length: 41 }, (_, i) => {
    const t = (i / 40) * 4 * expected * 1000;
    return `${(i / 40) * W},${H - fakeProgressAt(t, expected) * H}`;
  }).join(' ');
  const marker = Math.min(elapsed / (4 * expected * 1000), 1) * W;

  return (
    <div className='page fp-demo'>
      <h1>Thanh tiến trình giả</h1>
      <div className='toolbar'>
        <label className='fp-range'>
          dự kiến {expected}s
          <input type='range' min={1} max={10} value={expected} onChange={(e) => setExpected(Number(e.target.value))} disabled={running} />
        </label>
        <label className='fp-range'>
          thật {actual}s
          <input type='range' min={1} max={20} value={actual} onChange={(e) => setActual(Number(e.target.value))} disabled={running} />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={clock === 'scheduled'} onChange={(e) => setClock(e.target.checked ? 'scheduled' : 'wall')} disabled={running} /> đếm giờ như bản gốc (tổng các khoảng đã hẹn)
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={start}>
          Tải lên giả
        </button>
        <button className='btn' onClick={stop} disabled={!running}>
          Dừng
        </button>
      </div>
      <div className='fp-bar' role='progressbar' aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
        <div className={`fp-fill${p === 1 ? ' done' : ''}`} style={{ width: `${p * 100}%` }} />
      </div>
      <div className='stats'>
        <Stat label='tiến độ' value={`${(p * 100).toFixed(1)}%`} />
        <Stat label='thời gian thanh tính' value={`${(elapsed / 1000).toFixed(1)}s`} />
        <Stat label='tại đúng T' value={`${(fakeProgressAt(expected * 1000, expected) * 100).toFixed(1)}%`} />
      </div>
      <svg className='fp-chart' viewBox={`0 0 ${W} ${H}`} role='img' aria-label='Đường cong tiến độ theo thời gian'>
        <line x1={0} x2={W} y1={H - 0.98 * H} y2={H - 0.98 * H} className='cap' />
        <line x1={W / 4} x2={W / 4} y1={0} y2={H} className='t' />
        <polyline points={pts} />
        {elapsed > 0 && <line x1={marker} x2={marker} y1={0} y2={H} className='now' />}
      </svg>
      <p className='hint'>Vạch dọc mờ là T, vạch ngang là trần 98%. Bật đếm giờ như bản gốc rồi chuyển sang tab khác vài giây: setTimeout bị trình duyệt làm thưa đi, nên thanh chạy chậm hơn thời gian thật.</p>
      <section className='card fp-sizes'>
        <h2>Định dạng dung lượng</h2>
        <table>
          <thead>
            <tr>
              <th>byte</th>
              <th>bản gốc</th>
              <th>bản sửa</th>
              <th>vi, cơ số 1000</th>
            </tr>
          </thead>
          <tbody>
            {SIZES.map((n) => (
              <tr key={n}>
                <td>{n.toLocaleString('en')}</td>
                <td className={legacy(n).includes('Error') || legacy(n) === '1024 KB' ? 'bad' : ''}>{legacy(n)}</td>
                <td>{formatFileSize(n)}</td>
                <td>{formatFileSize(n, { locale: 'vi', base: 1000 })}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
