import { useRef, useState } from 'react';
import { getPageWithRetries, getWithRetries, type Page, type Params } from '../lib/shrinkingPageRetry';
import { Log, Stat, useLog } from './shared';

const TOTAL = 230;
const fastSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms / 5));

export default function ShrinkingPageDemo() {
  const [maxOk, setMaxOk] = useState(30);
  const [retries, setRetries] = useState(5);
  const [mutate, setMutate] = useState(true);
  const [loaded, setLoaded] = useState(0);
  const [calls, setCalls] = useState(0);
  const [busy, setBusy] = useState(false);
  const [callerLimit, setCallerLimit] = useState(100);
  const pageRef = useRef<Page<number> | null>(null);
  const { lines, add, clear } = useLog(40);

  // "Server": trang lớn hơn maxOk thì hết thời gian chờ.
  const fetchPage = async (p: Params): Promise<Page<number>> => {
    await new Promise((r) => setTimeout(r, 120));
    setCalls((c) => c + 1);
    const limit = Number(p.limit);
    const after = Number(p.after ?? 0);
    if (limit > maxOk) {
      add(`limit=${limit} → lỗi: quá thời gian chờ`, 'err');
      throw new Error('timeout');
    }
    const data = Array.from({ length: Math.min(limit, TOTAL - after) }, (_, i) => after + i + 1);
    add(`limit=${limit}, after=${after} → ${data.length} dòng`, 'ok');
    const end = after + data.length;
    return { data, nextParams: end < TOTAL ? { limit, after: end } : undefined };
  };

  async function first() {
    clear();
    setLoaded(0);
    setCalls(0);
    setBusy(true);
    const params: Params = { limit: 100 };
    try {
      const page = await getPageWithRetries(fetchPage, params, {
        retries,
        mutateParams: mutate,
        sleep: fastSleep,
        onRetry: (p, left) => add(`thử lại với limit=${p.limit}, còn ${left} lần`, 'muted'),
      });
      pageRef.current = page;
      setLoaded(page.data.length);
    } catch {
      add(`hết ${retries} lần gọi, bỏ cuộc`, 'err');
      pageRef.current = null;
    } finally {
      setCallerLimit(params.limit ?? 0);
      setBusy(false);
    }
  }

  async function more() {
    const p = pageRef.current;
    if (!p?.next) return;
    setBusy(true);
    try {
      const page = await p.next();
      pageRef.current = page;
      setLoaded((n) => n + page.data.length);
    } catch {
      add('trang kế cũng hết lượt thử', 'err');
    } finally {
      setBusy(false);
    }
  }

  async function countCalls(r: number) {
    let n = 0;
    await getWithRetries(
      async () => {
        n++;
        throw new Error('x');
      },
      {},
      { retries: r, sleep: async () => {} },
    ).catch(() => {});
    add(`retries=${r} → gọi ${n} lần`, 'muted');
  }

  return (
    <div className='page'>
      <p className='hint'>Server giả chỉ trả được trang có tối đa {maxOk} dòng, lớn hơn là quá thời gian chờ. Trang đầu xin 100 dòng; mỗi lần lỗi, limit giảm một nửa.</p>
      <div className='toolbar'>
        <label>
          Server chịu được{' '}
          <select value={maxOk} onChange={(e) => setMaxOk(+e.target.value)}>
            {[5, 12, 30, 60, 100].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>{' '}
          dòng
        </label>
        <label>
          retries{' '}
          <select value={retries} onChange={(e) => setRetries(+e.target.value)}>
            {[0, 1, 2, 3, 5, 8].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={mutate} onChange={(e) => setMutate(e.target.checked)} /> Sửa thẳng tham số (như bản gốc)
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn primary' disabled={busy} onClick={first}>
          Tải trang đầu
        </button>
        <button className='btn' disabled={busy || !pageRef.current?.next} onClick={more}>
          Tải thêm
        </button>
        <button className='btn' onClick={() => [0, 1, 2, 5].reduce((p, r) => p.then(() => countCalls(r)), Promise.resolve())}>
          Đếm số lần gọi theo retries
        </button>
      </div>
      <div className='stats'>
        <Stat label='Đã tải' value={`${loaded}/${TOTAL}`} />
        <Stat label='Số lần gọi' value={calls} />
        <Stat label='params.limit của người gọi sau đó' value={callerLimit} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
