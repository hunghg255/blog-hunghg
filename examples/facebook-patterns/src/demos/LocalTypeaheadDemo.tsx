import { useEffect, useMemo, useRef, useState } from 'react';
import { linearSearch, TypeaheadIndex, type Entry } from '../lib/localTypeahead';
import { Log, Stat, useLog } from './shared';
import './LocalTypeaheadDemo.css';

const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
const DEM = ['Văn', 'Thị', 'Minh', 'Ngọc', 'Thanh', 'Đức', 'Hữu', 'Quang', 'Gia', 'Bảo', 'Thu', 'Hoài'];
const TEN = ['An', 'Anh', 'Bình', 'Châu', 'Dũng', 'Giang', 'Hà', 'Hải', 'Hưng', 'Hùng', 'Khánh', 'Lan', 'Linh', 'Long', 'Mai', 'Nam', 'Nga', 'Phúc', 'Quân', 'Sơn', 'Tâm', 'Thảo', 'Trang', 'Tuấn', 'Uyên', 'Vy', 'Yến'];

function makePeople(from: number, n: number): Entry[] {
  let seed = from * 7919 + 17;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, (_, i) => ({
    id: String(from + i),
    title: `${HO[Math.floor(rnd() * HO.length)]} ${DEM[Math.floor(rnd() * DEM.length)]} ${TEN[Math.floor(rnd() * TEN.length)]}`,
    // 30 hội thoại gần đây có order nhỏ, đứng trước
    order: from + i < 30 ? from + i : undefined,
  }));
}

function timeIt(fn: () => unknown, runs = 20) {
  const t0 = performance.now();
  for (let i = 0; i < runs; i++) fn();
  return (performance.now() - t0) / runs;
}

export default function LocalTypeaheadDemo() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Entry[]>([]);
  const [status, setStatus] = useState<'active' | 'complete'>('active');
  const [keepSubs, setKeepSubs] = useState(true);
  const [server, setServer] = useState(true);
  const [loaded, setLoaded] = useState(2000);
  const [timing, setTiming] = useState({ index: 0, linear: 0 });
  const { lines, add, clear } = useLog(40);
  const addRef = useRef(add);
  addRef.current = add;
  const queryRef = useRef(query);
  queryRef.current = query;
  const firedRef = useRef(0);
  const [, force] = useState(0);

  const people = useRef<Entry[]>(makePeople(0, 2000));
  const index = useMemo(() => {
    const idx = new TypeaheadIndex<Entry>();
    idx.addLocal(people.current);
    return idx;
  }, []);
  const lastSub = useRef(0);

  useEffect(() => {
    if (!keepSubs && lastSub.current) index.unsubscribe(lastSub.current);
    if (!query.trim()) {
      setResults([]);
      return;
    }
    lastSub.current = index.search(query, (r, q, s) => {
      firedRef.current++;
      // đăng ký cũ vẫn có thể gọi lại: phải bỏ qua kết quả của query cũ
      if (q !== queryRef.current) return;
      setResults(r);
      setStatus(s);
    });
    setTiming({ index: timeIt(() => index.resultIds(query)), linear: timeIt(() => linearSearch(people.current, query)) });
    force((x) => x + 1);
    if (!server) return;
    // "server" trả kết quả sau 400 ms, đánh dấu query đã cạn
    const t = setTimeout(() => {
      const extra = [{ id: `srv-${query}`, title: `Trang ${query.trim()} (từ server)` }];
      index.addQueryResults(query, extra, 'complete');
      addRef.current(`server trả "${query}", cache theo tiền tố`, 'muted');
      force((x) => x + 1);
    }, 400);
    return () => clearTimeout(t);
  }, [query, index, keepSubs, server]);

  function loadMore() {
    const more = makePeople(loaded, 500);
    people.current = people.current.concat(more);
    const before = firedRef.current;
    index.addLocal(more);
    setLoaded((n) => n + 500);
    add(`tải thêm 500 bạn: ${firedRef.current - before} callback của đăng ký cũ chạy lại`, firedRef.current - before > 3 ? 'warn' : 'ok');
  }

  const stats = index.lastStats;

  return (
    <div className='page ta-demo'>
      <h1>Chỉ mục typeahead cục bộ</h1>
      <p className='hint'>
        {index.size.toLocaleString('vi-VN')} người, {index.vocabulary} từ khác nhau trong chỉ mục ngược. Từ đã gõ xong phải khớp đủ, từ cuối khớp tiền tố. Giao kết quả bằng bộ đếm: id phải khớp đủ từng từ theo thứ tự.
      </p>
      <input className='ta-input' value={query} placeholder='Gõ thử "nguyen th", "ha", "le minh" (không dấu cũng được)' onChange={(e) => setQuery(e.target.value)} aria-label='Tìm người' />
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={server} onChange={(e) => setServer(e.target.checked)} /> có kết quả server
        </label>
        <label className='switch'>
          <input type='checkbox' checked={keepSubs} onChange={(e) => setKeepSubs(e.target.checked)} /> giữ đăng ký như Messenger (không huỷ)
        </label>
        <button className='btn' onClick={loadMore}>
          Tải thêm 500 bạn (trang sau)
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='kết quả' value={query.trim() ? results.length : '—'} />
        <Stat label='ứng viên từ chỉ mục' value={stats && query.trim() ? stats.fromIndex : '—'} />
        <Stat label='từ duyệt để khớp tiền tố' value={stats && query.trim() ? stats.scannedTokens : '—'} />
        <Stat label='đăng ký đang chờ' value={index.subscriptionCount} />
      </div>
      <div className='split'>
        <div>
          <ul className='ta-list'>
            {results.slice(0, 12).map((e) => (
              <li key={e.id}>
                {e.title}
                {e.order != null && <span className='muted'> · hội thoại gần đây</span>}
              </li>
            ))}
          </ul>
          {query.trim() && (
            <p className='muted'>
              Trạng thái: {status === 'complete' ? 'đã cạn (server không còn gì)' : 'đang chờ thêm dữ liệu'}
              {stats?.cacheKey != null && ` · dùng lại cache của "${stats.cacheKey}"`}
              {stats?.verified && ' · có lọc lại bằng hàm so khớp đầy đủ'}
              {` · chỉ mục ${timing.index.toFixed(2)} ms, lọc tuyến tính ${timing.linear.toFixed(2)} ms`}
            </p>
          )}
        </div>
        <div className='sticky'>
          <Log lines={lines} />
        </div>
      </div>
    </div>
  );
}
