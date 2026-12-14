import { useMemo, useRef, useState } from 'react';
import { BadgeSideLoader, CountHistory, JewelModel } from '../lib/jewelBadge';
import { Log, Stat, useLog } from './shared';

/** Hai "tab" dùng chung một kênh: đánh dấu đã xem ở tab này thì tab kia về 0. */
export default function JewelBadgeDemo() {
  const [round, setRound] = useState(0);
  return <JewelBadgeInner key={round} onReset={() => setRound((r) => r + 1)} />;
}

function JewelBadgeInner({ onReset }: { onReset: () => void }) {
  const { lines, add, clear } = useLog(40);
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);
  const clock = useRef(0);
  const now = () => clock.current;
  const history = useMemo(() => new CountHistory({ now }), []);
  const tabs = useRef<JewelModel[]>([]);
  const [booted, setBooted] = useState(false);
  const [shellCount, setShellCount] = useState<number | null>(null);
  const loader = useMemo(() => new BadgeSideLoader(), []);
  const pendingClick = useRef<number | null>(null);
  const loads = useRef(0);

  useMemo(() => {
    loader.queueShell('notifications', { setCount: (c) => setShellCount(c), setHasNew: () => {} });
  }, [loader]);

  function boot() {
    const make = (label: string) => {
      const self: JewelModel = new JewelModel({
        name: 'notifications',
        initialCount: 2,
        history: label === 'A' ? history : undefined,
        broadcast: (msg) => {
          for (const other of tabs.current) if (other !== self) other.update(msg.count);
          add(`tab ${label} báo các tab khác: về ${msg.count}`, 'muted');
        },
        loadFlyout: async () => {
          loads.current++;
          add(`tab ${label}: tải nội dung menu (lần ${loads.current})`);
        },
      });
      return self;
    };
    const a = make('A');
    const b = make('B');
    tabs.current = [a, b];
    const o = loader.claim({ name: 'notifications', updateCountAndArgs: (_args, count) => a.update(count) });
    if (o) {
      a.update(o.count);
      b.update(o.count);
      add(`component dựng xong, lấy số đã cất: ${o.count}`, 'ok');
    } else add('component dựng xong, không có số nào cất sẵn');
    setBooted(true);
    rerender();
  }

  function serverPush(n: number) {
    clock.current += 1000;
    if (!booted) {
      loader.push('notifications', n);
      add(`server đẩy số ${n} trước khi component dựng: sửa thẳng huy hiệu và cất lại`, 'warn');
      return;
    }
    tabs.current.forEach((t) => t.update(n));
    add(`server đẩy số ${n} (t=${clock.current})`);
    rerender();
  }

  function pressDown() {
    clock.current += 1000;
    pendingClick.current = clock.current;
    add(`bấm biểu tượng ở t=${clock.current} (số đang hiện: ${tabs.current[0]?.count ?? shellCount ?? 2})`);
  }

  function handlerRuns() {
    const t = pendingClick.current;
    if (t == null) return add('chưa có lượt bấm nào', 'warn');
    pendingClick.current = null;
    clock.current += 1000;
    const a = tabs.current[0];
    if (a.open) a.toggleOpen(t);
    const { seenCount } = a.toggleOpen(t);
    add(`code xử lý chạy ở t=${clock.current}: số lúc bấm = ${seenCount}, số hiện tại trước khi mở = ${history.countAt('notifications', clock.current - 1)}`, 'ok');
    rerender();
  }

  const [a, b] = tabs.current;
  return (
    <div className='page'>
      <p className='hint'>Biểu tượng thông báo có số đỏ. Bấm "Bấm biểu tượng", cho server đẩy số mới, rồi mới để code xử lý chạy: lượt bấm vẫn được ghi với số người dùng đã thấy lúc bấm.</p>
      <div className='toolbar'>
        <button className='btn' onClick={() => serverPush(Math.floor(Math.random() * 9) + 1)}>
          Server đẩy số mới
        </button>
        <button className='btn primary' disabled={!booted} onClick={pressDown}>
          Bấm biểu tượng
        </button>
        <button className='btn' disabled={!booted} onClick={handlerRuns}>
          Code xử lý chạy
        </button>
        <button className='btn' disabled={booted} onClick={boot}>
          Dựng component
        </button>
        <button className='btn' disabled={!booted} onClick={() => { a.toggleOpen(clock.current); rerender(); }}>
          {a?.open ? 'Đóng menu tab A' : 'Mở menu tab A'}
        </button>
        <button className='btn' onClick={onReset}>Làm lại</button>
      </div>
      <div className='stats'>
        <Stat label='Tab A' value={booted ? `${a.count}${a.hasNew ? ' (mới)' : ''}` : `${shellCount ?? 2} (chưa dựng)`} />
        <Stat label='Tab B' value={booted ? `${b.count}${b.hasNew ? ' (mới)' : ''}` : '—'} />
        <Stat label='Bản ghi lịch sử' value={history.size('notifications')} />
        <Stat label='Lần tải menu' value={loads.current} />
      </div>
      <button className='btn' onClick={clear}>Xoá nhật ký</button>
      <Log lines={lines} />
    </div>
  );
}
