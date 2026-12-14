import { useEffect, useRef, useState } from 'react';
import { TabBlinker, TitleController, memoryStore, type SharedStore, type TitleTarget } from '../lib/titleBlink';
import { Log, useLog } from './shared';

const PERIOD = 700; // bản gốc 1500 ms, thu nhỏ để dễ thấy
const POLL = 600; // bản gốc đọc cookie mỗi 2000 ms
const SENDERS = ['Lan', 'Minh', 'Hoa'];

interface Tab {
  name: string;
  target: TitleTarget;
  titles: TitleController;
  blinker: TabBlinker;
}

function makeTab(name: string, store: SharedStore, onTitle: () => void): Tab {
  let value = 'Messenger';
  const target = {
    get title() {
      return value;
    },
    set title(v: string) {
      value = v;
      onTitle();
    },
  };
  const titles = new TitleController(target, undefined, PERIOD);
  return { name, target, titles, blinker: new TabBlinker(titles, store) };
}

export default function TitleBlinkDemo() {
  const log = useLog(12);
  const [, bump] = useState(0);
  const store = useRef(memoryStore());
  const tabs = useRef<Tab[] | null>(null);
  const [unread, setUnread] = useState(0);
  if (!tabs.current) tabs.current = ['Tab A', 'Tab B'].map((n) => makeTab(n, store.current, () => bump((x) => x + 1)));

  useEffect(() => {
    const id = setInterval(() => {
      for (const t of tabs.current ?? []) if (t.blinker.poll()) log.add(`${t.name} đọc trạng thái chung: đã xác nhận tới ${t.blinker.acknowledgedUntil}`, 'muted');
      bump((x) => x + 1);
    }, POLL);
    return () => {
      clearInterval(id);
      for (const t of tabs.current ?? []) t.blinker.acknowledge(Number.MAX_SAFE_INTEGER);
    };
  }, [log]);

  const message = (from: string) => {
    const ts = Date.now();
    const n = unread + 1;
    setUnread(n);
    for (const t of tabs.current ?? []) {
      t.titles.badge(n);
      const started = t.blinker.notify(`${from} nhắn tin`, ts);
      log.add(`${t.name}: ${started ? 'bắt đầu nhấp nháy' : 'đang nhấp nháy rồi, không xếp thêm'}`, started ? undefined : 'muted');
    }
  };

  const read = (t: Tab) => {
    t.blinker.acknowledge();
    log.add(`${t.name}: người dùng đọc tin, ghi mốc xác nhận vào chỗ chung`, 'ok');
    setUnread(0);
    for (const x of tabs.current ?? []) x.titles.set('Messenger');
  };

  const queueDemo = () => {
    const t = tabs.current![0];
    const handles = SENDERS.map((s) => t.titles.blink(`${s} đang gọi`));
    log.add('Tab A: xếp ba tiêu đề vào hàng đợi, sẽ gỡ "Minh" sau 3 giây', 'muted');
    setTimeout(() => {
      handles[1].stop();
      log.add('Gỡ "Minh"; con trỏ hàng đợi được chỉnh để không bỏ sót "Hoa"', 'muted');
    }, 3000);
    setTimeout(() => handles.forEach((h) => h.stop()), 7000);
  };

  return (
    <div className='page'>
      <p className='hint'>
        Hai tab cùng mở Messenger, chung một chỗ lưu (bản gốc dùng cookie). Tin mới làm cả hai tab nhấp nháy. Đọc ở một tab thì tab kia tự tắt ở lần đọc trạng thái kế tiếp.
      </p>
      <div className='toolbar'>
        {SENDERS.map((s) => (
          <button key={s} className='btn primary' onClick={() => message(s)}>
            Tin từ {s}
          </button>
        ))}
        <button className='btn' onClick={queueDemo}>
          Hàng đợi ba tiêu đề
        </button>
      </div>
      <div className='grid'>
        {tabs.current.map((t) => (
          <div key={t.name} className='card'>
            <div className='badge'>{t.name}</div>
            <div style={{ fontSize: 18, margin: '8px 0', fontWeight: 600 }}>{t.target.title}</div>
            <div className='muted'>
              Hàng đợi: {t.titles.blinking.join(' | ') || 'trống'} · con trỏ {t.titles.cursorIndex}
            </div>
            <div className='muted'>Đã xác nhận tới: {t.blinker.acknowledgedUntil || 0}</div>
            <button className='btn' onClick={() => read(t)}>
              Đọc ở {t.name}
            </button>
          </div>
        ))}
      </div>
      <p className='muted'>Chỗ lưu chung: {JSON.stringify(store.current.record)}</p>
      <Log lines={log.lines} />
    </div>
  );
}
