import { useMemo, useRef, useState } from 'react';
import { backoffIntervals, fetchWithRetry, legacyAllSettled, rateLimit, sleep } from '../lib/promiseRetry';
import { Log, Stat, useLog } from './shared';
import './PromiseRetryDemo.css';

const BASE = 500; // ms, bản gốc là 1 giây

export default function PromiseRetryDemo() {
  const [failRate, setFailRate] = useState(0.7);
  const [chargeAll, setChargeAll] = useState(false);
  const [query, setQuery] = useState('');
  const [rl, setRl] = useState({ calls: 0, runs: 0, lastArg: '—', nextGap: BASE });
  const { lines, add, clear } = useLog(60);
  const addRef = useRef(add);
  addRef.current = add;
  const queryRef = useRef(query);
  queryRef.current = query;
  const failRef = useRef(failRate);
  failRef.current = failRate;

  // ---- 1. gộp lời gọi + backoff ----
  const limiter = useMemo(() => {
    const intervals = backoffIntervals(BASE, Math.SQRT2);
    let last = BASE;
    const next = () => (last = intervals());
    const limited = rateLimit(
      (label: string) => {
        addRef.current(`chạy thật với tham số "${label}"`, 'ok');
        return label;
      },
      next,
      { chargeCoalescedCalls: chargeAll },
    );
    return { limited, peek: () => last };
  }, [chargeAll]);

  function burst() {
    for (let i = 1; i <= 5; i++) {
      limiter.limited(`lần ${i}`).then(() => {
        const s = limiter.limited.stats();
        setRl({ calls: s.calls, runs: s.runs, lastArg: `lần ${i}`, nextGap: limiter.peek() });
      });
    }
    const s = limiter.limited.stats();
    setRl((r) => ({ ...r, calls: s.calls, runs: s.runs, nextGap: limiter.peek() }));
    addRef.current('gọi 5 lần liền nhau', 'muted');
  }

  // ---- 2. tìm kiếm có thử lại ----
  async function search(q: string) {
    if (!q.trim()) return;
    const started = Date.now();
    const res = await fetchWithRetry({
      query: q,
      currentQuery: () => queryRef.current,
      initialDelay: BASE,
      request: async (qq, attempt) => {
        await sleep(150);
        if (Math.random() < failRef.current) throw new Error('HTTP 500');
        return `${Math.floor(Math.random() * 20) + 1} kết quả cho "${qq}" (lần ${attempt})`;
      },
      onAttempt: (n, at) => addRef.current(`"${q}" lần ${n} lúc +${at - started} ms`, n > 1 ? 'warn' : undefined),
    });
    if (res.kind === 'ok') addRef.current(res.value, 'ok');
    else if (res.kind === 'stale') addRef.current(`"${q}" bỏ: người dùng đã gõ tiếp (sau ${res.attempts} lần)`, 'muted');
    else addRef.current(`"${q}" thất bại sau ${res.attempts} lần`, 'err');
  }

  // ---- 3. allSettled ----
  async function compareAllSettled() {
    const make = () => [sleep(100).then(() => 'ảnh A'), Promise.reject(new Error('ảnh B lỗi')), sleep(300).then(() => 'ảnh C')];
    const native = await Promise.allSettled(make());
    addRef.current(`Promise.allSettled: ${native.map((r) => r.status).join(', ')}`, 'ok');
    const t0 = Date.now();
    try {
      await legacyAllSettled(make());
    } catch (e) {
      addRef.current(`PromiseUtil.allSettled: chờ ${Date.now() - t0} ms rồi vẫn reject "${(e as Error).message}"`, 'err');
    }
  }

  return (
    <div className='page pr-demo'>
      <h1>Gộp lời gọi, backoff và thử lại</h1>
      <section className='card pr-box'>
        <h2>1. Gộp lời gọi theo nhịp</h2>
        <p className='hint'>
          Các lời gọi trong cùng một cửa sổ nhận chung một promise; hàm chỉ chạy một lần với tham số của lời gọi cuối. Khoảng chờ bắt đầu {BASE} ms, nhân √2 mỗi lần.
        </p>
        <div className='toolbar'>
          <button className='btn primary' onClick={burst}>
            Gọi 5 lần liền nhau
          </button>
          <label className='switch'>
            <input type='checkbox' checked={chargeAll} onChange={(e) => setChargeAll(e.target.checked)} /> như bản gốc: lời gọi bị gộp cũng làm khoảng chờ tăng
          </label>
        </div>
        <div className='stats'>
          <Stat label='lời gọi' value={rl.calls} />
          <Stat label='lần chạy thật' value={rl.runs} />
          <Stat label='khoảng chờ vừa dùng' value={`${Math.round(rl.nextGap)} ms`} />
        </div>
      </section>
      <section className='card pr-box'>
        <h2>2. Tìm kiếm thử lại tối đa 3 lần</h2>
        <div className='toolbar'>
          <input
            className='pr-input'
            value={query}
            placeholder='Gõ một tên rồi Enter'
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && search(query)}
            aria-label='Tìm kiếm'
          />
          <label>
            Tỉ lệ lỗi{' '}
            <select value={failRate} onChange={(e) => setFailRate(+e.target.value)}>
              {[0, 0.5, 0.7, 1].map((v) => (
                <option key={v} value={v}>
                  {v * 100}%
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className='hint'>Đang thử lại mà gõ thêm chữ: lần thử kế tiếp thấy query đã đổi và dừng hẳn, không báo lỗi.</p>
      </section>
      <section className='card pr-box'>
        <h2>3. "allSettled" không phải allSettled</h2>
        <button className='btn' onClick={compareAllSettled}>
          So với Promise.allSettled
        </button>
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
