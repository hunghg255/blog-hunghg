import { useEffect, useMemo, useRef, useState } from 'react';
import { createFetchChain, MapResponseCache, Stream, type Operation, type Payload } from '../lib/fetchFallbackChain';
import { Log, Stat, useLog } from './shared';

const OPS: Operation[] = [
  { kind: 'query', name: 'ProfileQuery', id: '1001' },
  { kind: 'query', name: 'FeedQuery', id: '1002' },
  { kind: 'mutation', name: 'LikePostMutation', id: '2001' },
  { kind: 'mutation', name: 'MarkSeenMutation', id: '2002' },
];

export default function FetchChainDemo() {
  const [prefetchOn, setPrefetchOn] = useState(true);
  const [prefetchFails, setPrefetchFails] = useState(false);
  const [critical, setCritical] = useState(false);
  const [force, setForce] = useState(false);
  const [netCalls, setNetCalls] = useState(0);
  const [cacheSize, setCacheSize] = useState(0);
  const { lines, add, clear } = useLog(40);
  const cache = useMemo(() => new MapResponseCache(), []);
  // Bản tải trước server "đẩy sẵn" cho từng truy vấn, dùng một lần.
  const prefetched = useRef(new Set<string>());
  const settings = useRef({ prefetchFails, critical });
  settings.current = { prefetchFails, critical };
  const subs = useRef<(() => void)[]>([]);

  useEffect(() => () => subs.current.forEach((u) => u()), []);

  const fetch = useMemo(
    () =>
      createFetchChain({
        cache,
        cacheSafeMutations: { MarkSeenMutation: true },
        prefetch: (key) =>
          new Stream<Payload>((sink) => {
            if (!prefetched.current.has(key)) return sink.complete();
            const t = setTimeout(() => {
              if (settings.current.prefetchFails) sink.error(new Error('stream tải trước đứt'));
              else {
                sink.next({ data: { from: 'tải trước', key } });
                sink.complete();
              }
            }, 150);
            return () => clearTimeout(t);
          }),
        clearPrefetch: (key) => prefetched.current.delete(key),
        network: (op) =>
          new Stream<Payload>((sink) => {
            setNetCalls((n) => n + 1);
            const t = setTimeout(() => {
              sink.next(
                settings.current.critical && op.kind === 'query'
                  ? { errors: [{ message: 'Lỗi nghiêm trọng từ server', severity: 'CRITICAL' }] }
                  : { data: { from: 'mạng', name: op.name } },
              );
              sink.complete();
            }, 400);
            return () => clearTimeout(t);
          }),
      }),
    [cache],
  );

  function run(op: Operation) {
    const started = performance.now();
    const names = { prefetch: 'bản tải trước', cache: 'cache', network: 'mạng' } as const;
    let from = '';
    const unsub = fetch(op, { id: 4 }, {
      force,
      onSource: (s) => {
        from = names[s];
        if (s === 'network') add(`${op.name}: rơi xuống mạng`, 'muted');
      },
    }).subscribe({
      next: () => {
        add(`${op.name}: có dữ liệu từ ${from} sau ${Math.round(performance.now() - started)}ms`, 'ok');
        setCacheSize(cache.size);
      },
      error: (e) => add(`${op.name}: lỗi ${(e as Error).message}`, 'err'),
      complete: () => setCacheSize(cache.size),
    });
    subs.current.push(unsub);
  }

  function serverPush() {
    OPS.filter((o) => o.kind === 'query').forEach((o) => prefetched.current.add(o.id!));
    add('server đẩy sẵn bản tải trước cho ProfileQuery và FeedQuery', 'muted');
  }

  return (
    <div className='page'>
      <p className='hint'>Chuỗi: tải trước → cache → mạng. Nguồn sau chỉ chạy khi nguồn trước xong mà không có gì. Mutation xoá sạch cache, trừ MarkSeen nằm trong danh sách được phép.</p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={prefetchOn} onChange={(e) => setPrefetchOn(e.target.checked)} /> Có bước server đẩy sẵn
        </label>
        <label className='switch'>
          <input type='checkbox' checked={prefetchFails} onChange={(e) => setPrefetchFails(e.target.checked)} /> Bản tải trước bị đứt
        </label>
        <label className='switch'>
          <input type='checkbox' checked={critical} onChange={(e) => setCritical(e.target.checked)} /> Mạng trả lỗi CRITICAL
        </label>
        <label className='switch'>
          <input type='checkbox' checked={force} onChange={(e) => setForce(e.target.checked)} /> force (bỏ qua cache)
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn' disabled={!prefetchOn} onClick={serverPush}>
          Server đẩy sẵn
        </button>
        {OPS.map((op) => (
          <button key={op.name} className={op.kind === 'query' ? 'btn primary' : 'btn'} onClick={() => run(op)}>
            {op.name}
          </button>
        ))}
        <button
          className='btn'
          onClick={() => {
            clear();
            cache.clear();
            prefetched.current.clear();
            setCacheSize(0);
            setNetCalls(0);
          }}
        >
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Lần gọi mạng' value={netCalls} />
        <Stat label='Mục trong cache' value={cacheSize} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
