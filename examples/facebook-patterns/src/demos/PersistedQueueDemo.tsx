import { useEffect, useMemo, useRef, useState } from 'react';
import { LegacyLinkedQueue, MemoryStorage, PersistedQueue, type QueueEntry } from '../lib/persistedQueue';
import { StorageMutex } from '../lib/storageMutex';
import { Log, Stat, useLog } from './shared';
import './PersistedQueueDemo.css';

let tabSeq = 0;

export default function PersistedQueueDemo() {
  const storage = useMemo(() => new MemoryStorage(), []);
  const [tabNo, setTabNo] = useState(() => ++tabSeq);
  const [failing, setFailing] = useState(false);
  const [, force] = useState(0);
  const { lines, add, clear } = useLog(40);
  const failingRef = useRef(failing);
  failingRef.current = failing;
  const counter = useRef(1);

  const queue = useMemo(() => {
    const mutex = new StorageMutex('log_queue', { storage, pageId: `tab${tabNo}` });
    // StorageMutex xác nhận khoá sau một nhịp setTimeout, nên gom xong mới gửi tiếp
    const q: PersistedQueue<string> = new PersistedQueue<string>({
      name: 'log',
      storage,
      instanceId: `tab${tabNo}`,
      withLock: (cb) =>
        mutex.lock(
          () => {
            cb();
            mutex.unlock();
            q.drain();
            force((x) => x + 1);
          },
          () => add('tab khác đang giữ khoá, để lần sau', 'warn'),
        ),
    });
    return q;
  }, [storage, tabNo, add]);

  useEffect(() => {
    queue.setHandler((q) => {
      let e: QueueEntry<string> | null;
      while ((e = q.dequeue())) send(q, e);
      force((x) => x + 1);
    });
    // tab mới mở: gom phần tab cũ để lại
    queue.restore();
    force((x) => x + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue]);

  function send(q: PersistedQueue<string>, e: QueueEntry<string>) {
    setTimeout(() => {
      if (failingRef.current) {
        q.fail(e);
        add(`${e.item}: lỗi, đưa về đầu hàng`, 'err');
      } else {
        q.complete(e);
        add(`${e.item}: server nhận`, 'ok');
      }
      force((x) => x + 1);
    }, 700);
  }

  function enqueue() {
    const name = `log#${counter.current++}`;
    queue.enqueue(name);
    add(`thêm ${name}${queue.isActive() ? '' : ' (tab ẩn: ghi xuống storage)'}`);
    force((x) => x + 1);
  }
  function toggleVisible() {
    const next = !queue.isActive();
    queue.setActive(next);
    add(next ? 'tab hiện lại: gom storage, gửi tiếp' : 'tab ẩn: ngừng phát việc, ghi phần chưa xong xuống storage', 'muted');
    force((x) => x + 1);
  }
  function crash() {
    add(`tab${tabNo} bị đóng đột ngột; key của nó còn trong storage`, 'warn');
    queue.setActive(false);
    setTabNo(++tabSeq);
  }
  function retry() {
    queue.drain();
    force((x) => x + 1);
  }

  const snap = queue.snapshot();

  return (
    <div className='page pq-demo'>
      <h1>Hàng đợi lưu xuống storage khi tab ẩn</h1>
      <p className='hint'>
        Khi tab hiện, mọi việc ở RAM. Khi tab ẩn, hàng đợi ngừng phát việc và ghi phần chưa xong (kể cả đang gửi) xuống một key riêng của tab. Tab mới mở, hoặc tab hiện lại, giữ khoá rồi gom mọi key cùng tên.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={enqueue}>
          Thêm log
        </button>
        <button className='btn' onClick={toggleVisible}>
          {queue.isActive() ? 'Ẩn tab' : 'Hiện tab'}
        </button>
        <label className='switch'>
          <input type='checkbox' checked={failing} onChange={(e) => setFailing(e.target.checked)} /> Server lỗi
        </label>
        <button className='btn' onClick={retry}>
          Thử gửi lại
        </button>
        <button className='btn' onClick={crash}>
          Đóng tab đột ngột, mở tab mới
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='tab hiện tại' value={`tab${tabNo}`} />
        <Stat label='trạng thái' value={queue.isActive() ? 'hiện' : 'ẩn'} />
        <Stat label='đang chờ' value={snap.pending.length} />
        <Stat label='đang gửi' value={snap.inflight.length} />
        <Stat label='nạp lại từ storage' value={queue.stats.restored} />
      </div>
      <div className='split'>
        <div>
          <h3 className='pq-h'>RAM</h3>
          <div className='pq-row'>
            {snap.inflight.map((x) => (
              <span key={'i' + x} className='pq-chip inflight'>
                {x}
              </span>
            ))}
            {snap.pending.map((x) => (
              <span key={'p' + x} className='pq-chip'>
                {x}
              </span>
            ))}
            {snap.pending.length + snap.inflight.length === 0 && <span className='muted'>trống</span>}
          </div>
          <h3 className='pq-h'>localStorage (giả lập)</h3>
          <div className='pq-storage'>
            {storage.entries().length === 0 && <span className='muted'>trống</span>}
            {storage.entries().map(([k, v]) => (
              <div key={k}>
                <b>{k}</b> = {v}
              </div>
            ))}
          </div>
          <LegacyBug />
        </div>
        <div className='sticky'>
          <Log lines={lines} />
        </div>
      </div>
    </div>
  );
}

function LegacyBug() {
  const [result, setResult] = useState<{ legacy: string[]; fixed: string[]; legacySaved: string[] } | null>(null);
  function run() {
    // A, B, C đều đang gửi. A lỗi trước, rồi B, C thành công.
    const l = new LegacyLinkedQueue<string>();
    ['A', 'B', 'C'].forEach((x) => l.enqueue(x));
    const ln: Record<string, ReturnType<typeof l.dequeue>> = {};
    let n;
    while ((n = l.dequeue())) ln[n.item] = n;
    l.fail(ln.A!);
    const legacy: string[] = [];
    let m;
    while ((m = l.dequeue())) legacy.push(m.item); // handler chạy ngay sau khi A lỗi
    l.complete(ln.B!);
    l.complete(ln.C!);

    const q = new PersistedQueue<string>({ name: 'x', storage: null });
    ['A', 'B', 'C'].forEach((x) => q.enqueue(x));
    const qn: Record<string, QueueEntry<string>> = {};
    let e;
    while ((e = q.dequeue())) qn[e.item] = e;
    q.fail(qn.A);
    const fixed: string[] = [];
    while ((e = q.dequeue())) fixed.push(e.item);
    q.complete(qn.B);
    q.complete(qn.C);
    setResult({ legacy, fixed, legacySaved: l.enumerate() });
  }
  return (
    <div className='pq-bug'>
      <h3 className='pq-h'>Lỗi nối con trỏ ở bản gốc</h3>
      <p className='hint'>A, B, C đang cùng gửi. A lỗi trước (handler chạy lại ngay), sau đó B và C thành công.</p>
      <button className='btn' onClick={run}>
        Chạy kịch bản
      </button>
      {result && (
        <ul>
          <li>
            Bản gốc gửi lại: <b>{result.legacy.join(', ')}</b> (B, C đang bay vẫn bị gửi lần hai)
          </li>
          <li>
            Bản gốc sẽ ghi xuống storage khi ẩn tab: <b>{result.legacySaved.length ? result.legacySaved.join(', ') : 'không gì cả'}</b> (A bị mất)
          </li>
          <li>
            Bản viết lại gửi lại: <b>{result.fixed.join(', ')}</b>
          </li>
        </ul>
      )}
    </div>
  );
}
