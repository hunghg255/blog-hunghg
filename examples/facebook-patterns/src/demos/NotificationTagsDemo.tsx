import { useRef, useState } from 'react';
import { FakeNotificationCenter, LegacyNotifier, Notifier, fakeTimers } from '../lib/notificationTags';
import { Log, Stat, useLog } from './shared';

function setup() {
  const timers = fakeTimers();
  const oldCenter = new FakeNotificationCenter(true);
  const newCenter = new FakeNotificationCenter(true);
  const legacy = new LegacyNotifier((o) => oldCenter.show(o.title, o.tag), timers);
  const fresh = new Notifier((o) => newCenter.show(o.title, o.tag), timers);
  return { timers, oldCenter, newCenter, legacy, fresh, count: { A: 0, B: 0 } };
}

const THREADS = {
  A: { tag: 'thread-A', who: 'Lan', lines: ['chào bạn', 'tối nay đi ăn không?', 'mình đặt bàn rồi nhé', 'ở quán cũ'] },
  B: { tag: 'thread-B', who: 'Nhóm Gia đình', lines: ['Mẹ: cuối tuần về nhé', 'Bố: nhớ mua bánh', 'Em: con đến sau'] },
} as const;

export default function NotificationTagsDemo() {
  const { lines, add, clear } = useLog();
  const env = useRef(setup());
  const [, setTick] = useState(0);
  const e = env.current;

  function after(label: string) {
    e.oldCenter.flush();
    e.newCenter.flush();
    add(label, 'muted');
    add(`Bản gốc: đang hiện ${e.oldCenter.visible.map((n) => `"${n.title}"`).join(', ') || '(không)'}; bảng tag: ${[...e.legacy.byTag.keys()].join(', ') || '(trống)'}`, 'warn');
    add(`Bản mới: đang hiện ${e.newCenter.visible.map((n) => `"${n.title}"`).join(', ') || '(không)'}; bảng tag: ${e.fresh.tags().join(', ') || '(trống)'}`, 'ok');
    setTick((t) => t + 1);
  }

  function message(k: 'A' | 'B') {
    const th = THREADS[k];
    const text = th.lines[e.count[k]++ % th.lines.length];
    const title = `${th.who}: ${text}`;
    e.legacy.show({ title, tag: th.tag, onClick: () => {} });
    e.fresh.show({ title, tag: th.tag, onClick: () => {} });
    after(`Tin mới, tag ${th.tag}`);
  }

  function open(k: 'A' | 'B') {
    e.legacy.remove(THREADS[k].tag);
    e.fresh.remove(THREADS[k].tag);
    after(`Mở cuộc trò chuyện, gỡ thông báo ${THREADS[k].tag}`);
  }

  function closeAll() {
    e.legacy.closeAll();
    e.fresh.closeAll();
    after('Rời trang: đóng mọi thông báo');
  }

  function wait() {
    e.timers.advance(1000);
    after(`Trôi 1 giây (đồng hồ giả: ${e.timers.now() / 1000}s)`);
  }

  return (
    <div className='page'>
      <p className='hint'>
        Thông báo desktop cùng tag thay thế nhau: tin thứ hai của Lan đè lên tin thứ nhất. Trình duyệt bắn sự kiện close cho thông báo cũ ở một
        lượt sau. Bản gốc xoá theo tag trong close, nên xoá mất mục của thông báo mới, và lúc mở cuộc trò chuyện không gỡ được nó nữa. Thời gian
        dùng đồng hồ giả, thông báo tự đóng sau 5 giây.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => message('A')}>
          Tin mới từ Lan
        </button>
        <button className='btn' onClick={() => message('B')}>
          Tin mới từ nhóm Gia đình
        </button>
        <button className='btn' onClick={() => open('A')}>
          Mở cuộc trò chuyện với Lan
        </button>
        <button className='btn' onClick={closeAll}>
          Rời trang
        </button>
        <button className='btn' onClick={wait}>
          Trôi 1 giây
        </button>
        <button
          className='btn'
          onClick={() => {
            env.current = setup();
            clear();
            setTick((t) => t + 1);
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Thông báo đang hiện (gốc / mới)' value={`${e.oldCenter.visible.length} / ${e.newCenter.visible.length}`} />
        <Stat label='Tag trong bảng (gốc / mới)' value={`${e.legacy.byTag.size} / ${e.fresh.tags().length}`} />
        <Stat label='Đồng hồ giả' value={`${e.timers.now() / 1000}s`} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
