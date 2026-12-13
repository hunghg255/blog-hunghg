import { useRef, useState } from 'react';
import { EventBus, type Behavior } from '../lib/callbackDeps';
import { Log, Stat, useLog } from './shared';

const EVENTS: { type: string; label: string; behavior: Behavior }[] = [
  { type: 'login', label: 'Đăng nhập xong', behavior: 'persistent' },
  { type: 'data', label: 'Dữ liệu tải xong', behavior: 'persistent' },
  { type: 'click', label: 'Người dùng bấm', behavior: 'event' },
  { type: 'theme', label: 'Đổi giao diện', behavior: 'state' },
];

const WAITS: { name: string; deps: string[] }[] = [
  { name: 'Vẽ bảng tin', deps: ['login', 'data'] },
  { name: 'Mở menu', deps: ['data', 'click'] },
  { name: 'Chào người dùng', deps: ['login'] },
];

export default function CallbackDepsDemo() {
  const log = useLog(14);
  const bus = useRef<EventBus | null>(null);
  const [, bump] = useState(0);
  const [themeCount, setThemeCount] = useState(0);
  if (!bus.current) bus.current = new EventBus({ onError: (e) => log.add(String(e), 'err') });
  const b = bus.current;

  const reset = () => {
    bus.current = new EventBus({ onError: (e) => log.add(String(e), 'err') });
    log.clear();
    setThemeCount(0);
    bump((n) => n + 1);
  };

  const fire = (ev: (typeof EVENTS)[number]) => {
    const data = ev.type === 'theme' ? (themeCount % 2 ? 'sáng' : 'tối') : Date.now();
    if (ev.type === 'theme') setThemeCount((n) => n + 1);
    log.add(`inform('${ev.type}', ${ev.behavior})`, 'muted');
    b.inform(ev.type, data, ev.behavior);
    bump((n) => n + 1);
  };

  const wait = (w: (typeof WAITS)[number]) => {
    const id = b.when(w.deps, () => log.add(`Chạy: ${w.name}`, 'ok'));
    log.add(id === null ? `${w.name}: đủ điều kiện ngay, chạy luôn` : `${w.name}: chờ ${w.deps.join(' + ')}`, id === null ? 'ok' : undefined);
    bump((n) => n + 1);
  };

  const subscribeTheme = () => {
    b.subscribe('theme', (_t, d) => log.add(`Người nghe giao diện mới nhận: ${String(d)}`, 'ok'));
    log.add("subscribe('theme', 'all'): nhận ngay bản đang giữ (nếu có)", 'muted');
  };

  return (
    <div className='page'>
      <p className='hint'>
        Đăng ký "chạy khi đủ" trước hoặc sau khi sự kiện xảy ra đều được. Sự kiện bền (đăng nhập, dữ liệu) thỏa mãi mãi. Cú bấm là thoáng qua: chỉ tính cho ai đang chờ
        lúc đó. Thử đăng ký "Mở menu", bấm, rồi đăng ký "Mở menu" lần nữa.
      </p>
      <div className='toolbar'>
        {EVENTS.map((ev) => (
          <button key={ev.type} className='btn primary' onClick={() => fire(ev)}>
            {ev.label} <span className='muted'>({ev.behavior})</span>
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {WAITS.map((w) => (
          <button key={w.name} className='btn' onClick={() => wait(w)}>
            Chờ: {w.name}
          </button>
        ))}
        <button className='btn' onClick={subscribeTheme}>
          Nghe giao diện
        </button>
        <button className='btn' onClick={reset}>
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Callback đang chờ' value={b.deps.pendingCount} />
        {EVENTS.filter((e) => e.behavior !== 'event').map((e) => (
          <Stat key={e.type} label={`${e.type} đã thỏa`} value={b.deps.isSatisfied(e.type) ? 'có' : 'chưa'} />
        ))}
        <Stat label="query('theme')" value={String(b.query('theme') ?? 'null')} />
      </div>
      <Log lines={log.lines} />
    </div>
  );
}
