import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSharedTicker, formatRelative, formatRelativeIntl, msUntilNextChange, type RelFormat } from '../lib/relativeTime';
import { Stat } from './shared';
import './RelativeTimeDemo.css';

const S = 1000;
const M = 60 * S;
const H = 60 * M;
const D = 24 * H;

const POSTS: { who: string; ago: number }[] = [
  { who: 'Bài hẹn giờ (tương lai 3 phút)', ago: -3 * M },
  { who: 'Vừa đăng', ago: 5 * S },
  { who: 'Gần một phút', ago: 50 * S },
  { who: 'Một tiếng', ago: 59 * M + 50 * S },
  { who: 'Gần một ngày', ago: 23 * H + 59 * M },
  { who: 'Gần hai tuần', ago: 13 * D },
  { who: 'Gần một năm', ago: 364 * D },
  { who: 'Gần hai năm', ago: 729 * D },
];

const fmtDur = (ms: number) => (ms < M ? `${Math.round(ms / S)} giây` : ms < H ? `${Math.round(ms / M)} phút` : ms < D ? `${Math.round(ms / H)} giờ` : `${Math.round(ms / D)} ngày`);

export default function RelativeTimeDemo() {
  const [speed, setSpeed] = useState(60);
  const [skewMin, setSkewMin] = useState(0);
  const [format, setFormat] = useState<RelFormat>('normal');
  const [count, setCount] = useState(8);

  // Đồng hồ ảo: thời gian trôi nhanh `speed` lần; "giờ server" là gốc.
  const base = useRef({ real: Date.now(), virt: Date.now(), speed: 60 });
  const serverNow = useCallback(() => base.current.virt + (Date.now() - base.current.real) * base.current.speed, []);
  function changeSpeed(next: number) {
    base.current = { real: Date.now(), virt: serverNow(), speed: next };
    setSpeed(next);
  }

  const createdAt = useMemo(() => {
    const now = Date.now();
    return POSTS.map((p) => now - p.ago);
  }, []);

  // Một ticker cho cả trang, chu kỳ 60 giây ảo.
  const ticker = useMemo(() => createSharedTicker({ intervalMs: Math.max(50, 60_000 / speed) }), [speed]);
  const [stats, setStats] = useState(ticker.stats());
  useEffect(() => {
    setStats(ticker.stats());
    const id = setInterval(() => setStats(ticker.stats()), 250);
    return () => clearInterval(id);
  }, [ticker]);

  const now = serverNow();
  const clientNow = now + skewMin * M;

  return (
    <div className='page rt-demo'>
      <h1>“5 phút trước” cho cả trang</h1>
      <p className='hint'>Mỗi nhãn đăng ký vào một bộ hẹn giờ chung. Cả trang chỉ có một setInterval 60 giây, chạy ở độ ưu tiên thấp, rồi mọi nhãn cùng tính lại chữ. Thời gian trong demo trôi nhanh để thấy chữ đổi.</p>
      <div className='toolbar'>
        <label>
          Tốc độ{' '}
          <select value={speed} onChange={(e) => changeSpeed(+e.target.value)}>
            <option value={1}>thật (1×)</option>
            <option value={60}>1 giây = 1 phút</option>
            <option value={3600}>1 giây = 1 giờ</option>
          </select>
        </label>
        <label>
          Kiểu chữ{' '}
          <select value={format} onChange={(e) => setFormat(e.target.value as RelFormat)}>
            <option value='normal'>normal</option>
            <option value='shortened'>shortened</option>
            <option value='minimized'>minimized</option>
          </select>
        </label>
        <label>
          Đồng hồ máy lệch{' '}
          <input type='range' min={-10} max={10} value={skewMin} onChange={(e) => setSkewMin(+e.target.value)} /> {skewMin > 0 ? '+' : ''}
          {skewMin} phút
        </label>
        <label>
          Số nhãn{' '}
          <input type='range' min={1} max={8} value={count} onChange={(e) => setCount(+e.target.value)} /> {count}
        </label>
      </div>
      <div className='stats'>
        <Stat label='nhãn đang nghe' value={stats.listeners} />
        <Stat label='setInterval đang chạy' value={stats.active ? 1 : 0} />
        <Stat label='lần tick' value={stats.ticks} />
        <Stat label='lần tính lại' value={stats.runs} />
      </div>
      <table className='rt-table'>
        <thead>
          <tr>
            <th>Bài</th>
            <th>Bản gốc, giờ server</th>
            <th>Bản gốc, giờ máy</th>
            <th>Intl.RelativeTimeFormat</th>
            <th>Đổi chữ sau</th>
          </tr>
        </thead>
        <tbody>
          {POSTS.slice(0, count).map((p, i) => (
            <Row key={p.who} who={p.who} at={createdAt[i]} ticker={ticker} serverNow={serverNow} skew={skewMin * M} format={format} />
          ))}
        </tbody>
      </table>
      <p className='hint'>
        Giờ máy lệch {skewMin} phút: cột “giờ máy” là khi tính bằng Date.now() thay vì giờ server (bản gốc dùng ServerTime để tránh). Bài tương lai, dù 3 phút hay 3 ngày, đều thành “vài giây trước” ở bản gốc. Hiện tại (giờ server): {new Date(now).toLocaleString('vi-VN')}; giờ máy {new Date(clientNow).toLocaleTimeString('vi-VN')}.
      </p>
    </div>
  );
}

function Row({
  who,
  at,
  ticker,
  serverNow,
  skew,
  format,
}: {
  who: string;
  at: number;
  ticker: ReturnType<typeof createSharedTicker>;
  serverNow: () => number;
  skew: number;
  format: RelFormat;
}) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => ticker.subscribe(() => setNow(serverNow())), [ticker, serverNow]);
  const label = formatRelative(now, at, format);
  const [flash, setFlash] = useState(false);
  const prev = useRef(label);
  useEffect(() => {
    if (prev.current !== label) {
      prev.current = label;
      setFlash(true);
      const id = setTimeout(() => setFlash(false), 400);
      return () => clearTimeout(id);
    }
  }, [label]);
  return (
    <tr>
      <td>{who}</td>
      <td className={flash ? 'rt-flash' : undefined}>{label}</td>
      <td>{formatRelative(now + skew, at, format)}</td>
      <td>{formatRelativeIntl(now, at)}</td>
      <td className='rt-muted'>{fmtDur(msUntilNextChange(now, at))}</td>
    </tr>
  );
}
