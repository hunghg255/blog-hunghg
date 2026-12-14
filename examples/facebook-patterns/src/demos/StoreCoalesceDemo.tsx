import { useRef, useState } from 'react';
import { connectEager, connectLegacy, connectStores, createStore, manualSchedule, pickAll } from '../lib/storeCoalesce';
import { Log, Stat, useLog } from './shared';

const VISIBLE = ['u1', 'u2'];

function setup() {
  const friends = createStore<ReadonlyMap<string, string>>(
    new Map([
      ['u1', 'Lan'],
      ['u2', 'Minh'],
      ['u3', 'Hoa'],
    ]),
  );
  const unread = createStore(0);
  const settings = createStore({ sound: true });
  const stores = [friends, unread, settings];
  const clock = manualSchedule();
  const childRenders = { eager: 0, fresh: 0 };

  let eagerPrevMap: ReadonlyMap<string, string> | null = null;
  const eager = connectEager(
    stores,
    () => ({ visible: new Map(VISIBLE.filter((k) => friends.get().has(k)).map((k) => [k, friends.get().get(k)!])), unread: unread.get(), settings: settings.get() }),
    (s) => {
      if (s.visible !== eagerPrevMap) childRenders.eager++;
      eagerPrevMap = s.visible;
    },
  );
  const legacy = connectLegacy(stores, () => ({ friends: friends.get(), unread: unread.get(), settings: settings.get() }), () => {}, clock.schedule);
  let picked: ReadonlyMap<string, string> | undefined;
  const fresh = connectStores(
    stores,
    () => {
      picked = pickAll(VISIBLE, friends.get(), picked);
      return { visible: picked, unread: unread.get(), settings: settings.get() };
    },
    () => {
      childRenders.fresh++;
    },
    { schedule: clock.schedule },
  );
  return { friends, unread, settings, clock, eager, legacy, fresh, childRenders, unmounted: false };
}

export default function StoreCoalesceDemo() {
  const { lines, add, clear } = useLog();
  const env = useRef(setup());
  const [, setTick] = useState(0);
  const e = env.current;

  function act(label: string, fn: () => void) {
    const before = { eager: e.eager.stats.computes, legacy: e.legacy.stats.computes, fresh: e.fresh.stats.computes, pushes: e.fresh.stats.pushes };
    fn();
    const waiting = e.clock.pending();
    e.clock.flush();
    add(label, 'muted');
    add(`Tính lại ngay mỗi lần báo: +${e.eager.stats.computes - before.eager} lần tính`, 'warn');
    add(`Bản gốc (gom một lần mỗi lượt): +${e.legacy.stats.computes - before.legacy} lần tính, đẩy state ${e.legacy.stats.computes - before.legacy} lần${waiting && e.unmounted ? `, ${waiting} việc hẹn vẫn chạy sau khi đã gỡ (bị chặn nhờ cờ isMounted)` : ''}`, 'warn');
    add(`Bản mới: +${e.fresh.stats.computes - before.fresh} lần tính, đẩy state ${e.fresh.stats.pushes - before.pushes} lần`, 'ok');
    setTick((t) => t + 1);
  }

  const syncAll = () =>
    act('Gói đồng bộ đổi cả ba store trong cùng một lượt', () => {
      const f = new Map(e.friends.get());
      f.set('u2', f.get('u2') === 'Minh' ? 'Minh (đang bận)' : 'Minh');
      e.friends.set(f);
      e.unread.set(e.unread.get() + 1);
      e.settings.set({ sound: !e.settings.get().sound });
    });
  const noop = () => act('Store phát change nhưng giá trị như cũ', () => e.unread.set(e.unread.get()));
  const offscreen = () =>
    act('Đổi tên người không nằm trong danh sách đang xem (u3)', () => {
      const f = new Map(e.friends.get());
      f.set('u3', f.get('u3') === 'Hoa' ? 'Hoà' : 'Hoa');
      e.friends.set(f);
    });
  const unmountThenEmit = () =>
    act('Một store phát change, rồi component bị gỡ ngay trong lượt đó', () => {
      e.unread.set(e.unread.get() + 1);
      e.eager.dispose();
      e.legacy.dispose();
      e.fresh.dispose();
      e.unmounted = true;
    });

  return (
    <div className='page'>
      <p className='hint'>
        Một component đọc ba store: danh sách bạn, số tin chưa đọc và cài đặt. Nó chỉ hiện hai người u1 và u2. Ba cách nối cùng nghe các store
        đó: tính lại ngay mỗi lần báo, bản gốc gom một lần mỗi lượt, và bản mới gom, bỏ qua kết quả không đổi, giữ nguyên Map danh sách nếu hai
        người đang xem không đổi.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={syncAll}>
          Gói đồng bộ đổi cả ba store
        </button>
        <button className='btn' onClick={noop}>
          Store báo đổi mà không đổi gì
        </button>
        <button className='btn' onClick={offscreen}>
          Đổi tên người ngoài danh sách đang xem
        </button>
        <button className='btn' onClick={unmountThenEmit} disabled={e.unmounted}>
          Phát change rồi gỡ component ngay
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
        <Stat label='Lần tính (ngay / gốc / mới)' value={`${e.eager.stats.computes} / ${e.legacy.stats.computes} / ${e.fresh.stats.computes}`} />
        <Stat label='Lần đẩy state (gốc / mới)' value={`${e.legacy.stats.computes} / ${e.fresh.stats.pushes}`} />
        <Stat label='Danh sách bạn vẽ lại (Map mới / pickAll)' value={`${e.childRenders.eager} / ${e.childRenders.fresh}`} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
