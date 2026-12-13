import { useEffect, useMemo, useRef, useState } from 'react';
import { createSubscriptionHub, type Connection, type SubscriptionHandle, type TransportClient } from '../lib/deferredSubscription';
import { Log, Stat, sleep, useLog } from './shared';
import './DeferredSubscriptionDemo.css';

const TOPICS = ['rs/typing', 'rs/presence', 'feed/comments', 'feed/reactions'];

interface Row {
  key: number;
  handle: SubscriptionHandle;
  got: number;
  leaked: number;
  state: string;
}

/** Bản sao hành vi Facebook: unsubscribe chỉ đặt cờ, tin vẫn tới listener cho tới khi luồng đóng thật. */
function fbLikeSubscribe(open: () => Promise<Connection & { setListener(fn: () => void): void }>, onMessage: () => void) {
  const p = open().then((c) => {
    c.setListener(onMessage);
    return c;
  });
  return {
    unsubscribed: false,
    unsubscribe() {
      this.unsubscribed = true;
      return p.then((c) => c.cancel());
    },
  };
}

export default function DeferredSubscriptionDemo() {
  const { lines, add, clear } = useLog(40);
  const [loadMs, setLoadMs] = useState(1200);
  const [closeMs, setCloseMs] = useState(800);
  const [fbMode, setFbMode] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [loads, setLoads] = useState(0);
  const timing = useRef({ loadMs, closeMs });
  timing.current = { loadMs, closeMs };
  const keyRef = useRef(0);

  // Máy chủ giả: mỗi kết nối mở xong thì đẩy một tin mỗi 300 ms; huỷ thì mất closeMs mới im.
  const makeClient = (name: string): TransportClient => ({
    async open(topic, onMessage, onStatus) {
      await sleep(250);
      onStatus('accepted');
      let n = 0;
      const timer = setInterval(() => onMessage({ topic, payload: ++n }), 300);
      setTimeout(() => onStatus('started'), 50);
      add(`[${name}] luồng ${topic} đã mở`, 'muted');
      return {
        cancel: async () => {
          await sleep(timing.current.closeMs);
          clearInterval(timer);
          onStatus('closed');
          add(`[${name}] luồng ${topic} đã đóng thật`, 'muted');
        },
      };
    },
  });

  const hub = useMemo(
    () =>
      createSubscriptionHub({
        routeOf: (t) => (t.startsWith('rs/') ? 'stream' : 'pubsub'),
        load: {
          stream: async () => {
            setLoads((n) => n + 1);
            add(`Tải thư viện luồng request (${timing.current.loadMs} ms)…`);
            await sleep(timing.current.loadMs);
            return makeClient('stream');
          },
          pubsub: async () => {
            setLoads((n) => n + 1);
            add(`Tải thư viện pub/sub (${timing.current.loadMs} ms)…`);
            await sleep(timing.current.loadMs);
            return makeClient('pubsub');
          },
        },
      }),
    [],
  );

  const bump = (key: number, patch: (r: Row) => Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch(r) } : r)));

  const subscribe = (topic: string) => {
    const key = ++keyRef.current;
    let handle: SubscriptionHandle;
    if (fbMode) {
      // Mô phỏng: listener không có cổng chặn.
      let listener = () => {};
      const fake = fbLikeSubscribe(
        async () => {
          await sleep(timing.current.loadMs + 250);
          const timer = setInterval(() => listener(), 300);
          return {
            setListener: (fn) => (listener = fn),
            cancel: async () => {
              await sleep(timing.current.closeMs);
              clearInterval(timer);
            },
          };
        },
        () => bump(key, (r) => (fake.unsubscribed ? { leaked: r.leaked + 1 } : { got: r.got + 1 })),
      );
      handle = {
        topic,
        transport: hub.transportOf(topic),
        isUnsubscribed: () => fake.unsubscribed,
        unsubscribe: () => fake.unsubscribe(),
      };
    } else {
      handle = hub.subscribe(topic, () => bump(key, (r) => (handle.isUnsubscribed() ? { leaked: r.leaked + 1 } : { got: r.got + 1 })), {
        onLifecycle: (e) => bump(key, () => ({ state: e })),
        onSubscribed: () => add(`${topic}: đã đăng ký xong`, 'ok'),
      });
    }
    setRows((rs) => [...rs, { key, handle, got: 0, leaked: 0, state: 'đang chờ kết nối' }]);
    add(`subscribe("${topic}") trả handle ngay, đi đường ${handle.transport}`);
  };

  const unsubscribe = (row: Row) => {
    const { unsubscribe: un } = row.handle;
    bump(row.key, () => ({ state: 'đang huỷ' }));
    add(`unsubscribe ${row.handle.topic}${row.state === 'đang chờ kết nối' ? ' (kết nối còn chưa xong)' : ''}`, 'warn');
    void un().then(() => bump(row.key, () => ({ state: 'đã huỷ' })));
  };

  useEffect(() => () => rows.forEach((r) => void r.handle.unsubscribe()), []);

  const leaked = rows.reduce((s, r) => s + r.leaked, 0);

  return (
    <div className='page dsd-demo'>
      <p className='hint'>
        Bấm một chủ đề rồi bấm "Huỷ" ngay, khi kết nối còn đang tải. Tin tới sau lúc huỷ được đếm riêng: bản viết lại chặn chúng, kiểu Facebook thì không.
      </p>
      <div className='toolbar'>
        <label>
          Tải thư viện{' '}
          <select value={loadMs} onChange={(e) => setLoadMs(+e.target.value)}>
            <option value={300}>300 ms</option>
            <option value={1200}>1200 ms</option>
            <option value={2500}>2500 ms</option>
          </select>
        </label>
        <label>
          Luồng đóng mất{' '}
          <select value={closeMs} onChange={(e) => setCloseMs(+e.target.value)}>
            <option value={0}>0 ms</option>
            <option value={800}>800 ms</option>
            <option value={2000}>2000 ms</option>
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={fbMode} onChange={(e) => setFbMode(e.target.checked)} />
          Kiểu Facebook (không chặn tin sau khi huỷ)
        </label>
      </div>
      <div className='toolbar'>
        {TOPICS.map((t) => (
          <button key={t} className='btn' onClick={() => subscribe(t)}>
            + {t}
          </button>
        ))}
        <button
          className='btn'
          onClick={() => {
            rows.forEach((r) => void r.handle.unsubscribe());
            setRows([]);
            clear();
          }}
        >
          Dọn hết
        </button>
      </div>
      <div className='stats'>
        <Stat label='đăng ký' value={rows.length} />
        <Stat label='lần tải thư viện' value={loads} />
        <Stat label='tin lọt sau khi huỷ' value={leaked} />
      </div>
      <table className='dsd-table'>
        <thead>
          <tr>
            <th>Chủ đề</th>
            <th>Đường</th>
            <th>Trạng thái</th>
            <th>Tin nhận</th>
            <th>Lọt sau huỷ</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>{r.handle.topic}</td>
              <td className='muted'>{r.handle.transport}</td>
              <td>{r.state}</td>
              <td>{r.got}</td>
              <td className={r.leaked ? 'bad' : ''}>{r.leaked}</td>
              <td>
                <button className='btn' disabled={r.handle.isUnsubscribed()} onClick={() => unsubscribe(r)}>
                  Huỷ
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Log lines={lines} />
    </div>
  );
}
