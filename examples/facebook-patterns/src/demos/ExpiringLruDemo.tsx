import { useEffect, useMemo, useRef, useState } from 'react';
import { ExpiringLru, stableKey } from '../lib/expiringLru';
import { Log, Stat, useLog } from './shared';
import './ExpiringLruDemo.css';

const KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
const MAX = 4;

export default function ExpiringLruDemo() {
  const [auto, setAuto] = useState(false);
  const [sweepSec, setSweepSec] = useState(6);
  const [, tick] = useState(0);
  const log = useLog(40);
  const rerender = () => tick((x) => x + 1);

  // Chu kỳ quét do demo điều khiển (nút bấm hoặc tự động), nên cache tắt đồng hồ riêng.
  const cache = useMemo(() => new ExpiringLru<{ user: string }, string>((k) => stableKey(k), { maxSize: MAX, sweepMs: 0 }), []);
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [left, setLeft] = useState(sweepSec);

  function sweep() {
    const before = cache.snapshot();
    cache.sweep();
    const after = new Set(cache.snapshot().map((e) => e.key));
    const gone = before.filter((e) => !after.has(e.key)).map((e) => JSON.parse(e.key).user);
    log.add(gone.length ? `Quét: xoá ${gone.join(', ')} (không được đọc từ lần quét trước), hạ cờ các mục còn lại` : 'Quét: mọi mục đều đã được đọc, chỉ hạ cờ', gone.length ? 'warn' : 'muted');
    setLeft(sweepSec);
    rerender();
  }

  const sweepRef = useRef(sweep);
  sweepRef.current = sweep;
  useEffect(() => {
    if (!auto) return;
    let remaining = sweepSec;
    setLeft(remaining);
    const id = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        sweepRef.current();
        remaining = sweepSec;
      }
      setLeft(remaining);
    }, 1000);
    return () => clearInterval(id);
  }, [auto, sweepSec]);

  function read(k: string) {
    const v = cache.get({ user: k });
    if (v === undefined) {
      setMisses((m) => m + 1);
      const evicted = cache.set({ user: k }, `hồ sơ ${k} (tải lúc ${new Date().toLocaleTimeString('vi-VN')})`);
      log.add(`Đọc ${k}: không có, tải về rồi ghi vào cache${evicted ? ', đầy nên đuổi mục cũ nhất' : ''}`, evicted ? 'err' : undefined);
    } else {
      setHits((h) => h + 1);
      log.add(`Đọc ${k}: có sẵn, chuyển lên cuối hàng và bật cờ đã đọc`, 'ok');
    }
    rerender();
  }

  const snap = cache.snapshot();
  return (
    <div className='page lru-demo'>
      <h1>LRU có hạn dùng</h1>
      <p className='hint'>
        Cache tối đa {MAX} mục. Map giữ thứ tự chèn nên mục bên trái là mục lâu không dùng nhất. Mỗi mục có một cờ “đã đọc”. Mỗi vòng quét xoá mục chưa được đọc kể từ vòng trước, và hạ cờ những mục còn lại: một mục sống từ một tới hai chu kỳ kể từ lần đọc cuối.
      </p>
      <div className='toolbar'>
        {KEYS.map((k) => (
          <button key={k} onClick={() => read(k)}>
            Đọc {k}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='primary' onClick={sweep}>
          Quét ngay
        </button>
        <label>
          <input type='checkbox' checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Tự quét mỗi
        </label>
        <input type='number' min={2} max={30} value={sweepSec} onChange={(e) => setSweepSec(+e.target.value)} /> giây {auto && <span className='lru-muted'>(còn {left} giây)</span>}
        <button
          onClick={() => {
            cache.clear();
            log.add('Xoá hết', 'muted');
            rerender();
          }}
        >
          Xoá hết
        </button>
      </div>
      <div className='lru-row'>
        <span className='lru-muted'>cũ nhất →</span>
        {snap.length === 0 && <span className='lru-muted'>(trống)</span>}
        {snap.map((e) => (
          <div key={e.key} className={`lru-cell ${e.accessed ? 'on' : 'off'}`} title={e.data}>
            <b>{JSON.parse(e.key).user}</b>
            <span>{e.accessed ? 'đã đọc' : 'chưa đọc'}</span>
          </div>
        ))}
        <span className='lru-muted'>← mới nhất</span>
      </div>
      <div className='stats'>
        <Stat label='trúng' value={hits} />
        <Stat label='trượt' value={misses} />
        <Stat label='đuổi vì đầy' value={cache.evicted} />
        <Stat label='xoá vì hết hạn' value={cache.expired} />
      </div>
      <p className='hint'>Key là object {'{ user }'}; keyFn biến nó thành chuỗi ổn định nên hai object khác nhau cùng nội dung trỏ tới một mục.</p>
      <Log lines={log.lines} />
    </div>
  );
}
