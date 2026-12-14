import { useEffect, useRef, useState } from 'react';
import { browserCrossTab, createBroadcastEmitter, createCrossTabEmitter, createStorageHub } from '../lib/crossTabEvents';
import { Log, Stat, useLog } from './shared';
import './CrossTabDemo.css';

const TAB_NAME = Math.random().toString(36).slice(2, 6).toUpperCase();

export default function CrossTabDemo() {
  const { lines, add, clear } = useLog(50);
  const addRef = useRef(add);
  addRef.current = add;
  const [legacy, setLegacy] = useState(true);
  const [sim, setSim] = useState({ sent: 0, b: 0, c: 0 });

  // ---- 1. tab thật ----
  // Tạo trong effect (không phải useMemo) để StrictMode chạy effect hai lần
  // vẫn có kênh mới sau lần dọn dẹp đầu.
  const realRef = useRef<ReturnType<typeof browserCrossTab> | null>(null);
  const bcRef = useRef<ReturnType<typeof createBroadcastEmitter>>(null);
  const [ready, setReady] = useState({ storage: false, bc: false });
  useEffect(() => {
    let real: ReturnType<typeof browserCrossTab> | null = null;
    try {
      real = browserCrossTab('fbdemo', { clearAfterWrite: true });
    } catch {
      real = null;
    }
    const bc = createBroadcastEmitter('fbdemo-bc');
    realRef.current = real;
    bcRef.current = bc;
    setReady({ storage: !!real, bc: !!bc });
    const off1 = real?.on('hello', (from, at) => {
      if (from !== TAB_NAME) addRef.current(`localStorage: tab ${String(from)} chào lúc ${String(at)}`, 'ok');
    });
    const off2 = bc?.on('hello', (from) => {
      if (from !== TAB_NAME) addRef.current(`BroadcastChannel: tab ${String(from)} chào`, 'ok');
    });
    return () => {
      off1?.();
      off2?.();
      real?.destroy();
      bc?.destroy();
    };
  }, []);

  function sayHello() {
    const at = new Date().toLocaleTimeString('vi-VN', { hour12: false });
    realRef.current?.emit('hello', TAB_NAME, at);
    bcRef.current?.emit('hello', TAB_NAME);
    addRef.current(`tab ${TAB_NAME} đã phát "hello" qua cả hai đường`, 'muted');
  }

  // ---- 2. mô phỏng ba tab ----
  function simulate() {
    const hub = createStorageHub();
    const frozen = () => 1700000000000; // cùng một mili giây
    const a = createCrossTabEmitter('chat', { ...hub.tab(), now: frozen, legacy, tabId: 'A' });
    const b = createCrossTabEmitter('chat', { ...hub.tab(), now: frozen, legacy, tabId: 'B' });
    const c = createCrossTabEmitter('chat', { ...hub.tab(), now: frozen, legacy, tabId: 'C' });
    b.on('typing', () => addRef.current('tab B nhận sự kiện tên "typing" (bị cắt mất ":start")', 'warn'));
    a.emit('typing:start', 'Lan');
    a.emit('typing:start', 'Lan');
    a.emit('typing:start', 'Lan');
    setSim({ sent: 3, b: b.stats().received, c: c.stats().received });
    addRef.current(`${legacy ? 'như bản gốc' : 'bản sửa'}: A phát 3 lần trong cùng 1 ms, B nhận ${b.stats().received}, C nhận ${c.stats().received}`, legacy ? 'warn' : 'ok');
  }

  return (
    <div className='page xt-demo'>
      <h1>Sự kiện giữa các tab</h1>
      <section className='card xt-box'>
        <h2>1. Hai tab thật</h2>
        <p className='hint'>
          Tab này tên <b>{TAB_NAME}</b>. Mở thêm một tab rồi bấm "Chào" ở tab bất kỳ: tab kia nhận qua sự kiện <code>storage</code> và qua BroadcastChannel{ready.bc ? '' : ' (chưa sẵn sàng hoặc trình duyệt không có)'}.
        </p>
        <div className='toolbar'>
          <a className='btn' href={typeof window === 'undefined' ? '#' : window.location.href} target='_blank' rel='noopener'>
            Mở tab mới ↗
          </a>
          <button className='btn primary' onClick={sayHello} disabled={!ready.storage}>
            Chào các tab khác
          </button>
        </div>
      </section>
      <section className='card xt-box'>
        <h2>2. Ba tab giả lập, đồng hồ đứng yên</h2>
        <p className='hint'>Tab A phát "typing:start" ba lần trong cùng một mili giây. setItem với giá trị y hệt không phát sự kiện storage.</p>
        <div className='toolbar'>
          <label className='switch'>
            <input type='checkbox' checked={legacy} onChange={(e) => setLegacy(e.target.checked)} /> như bản gốc (gói tin {'{__t, __v}'}, tên lấy bằng split(':')[1])
          </label>
          <button className='btn primary' onClick={simulate}>
            Chạy
          </button>
        </div>
        <div className='stats'>
          <Stat label='A đã phát' value={sim.sent} />
          <Stat label='B nhận' value={sim.b} />
          <Stat label='C nhận' value={sim.c} />
        </div>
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
