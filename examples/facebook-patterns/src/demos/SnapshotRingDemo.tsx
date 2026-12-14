import { useRef, useState } from 'react';
import { LegacySnapshotQueue, type Snapshot, SnapshotRing } from '../lib/snapshotRing';
import { Log, Stat, useLog } from './shared';

type Snap = Snapshot<number>;

const show = (list: ReadonlyArray<Snap | undefined>) =>
  Array.from(list, (s) => (s === undefined ? '·' : `#${s.seq}`)).join(' ');

function setup(capacity: number) {
  const env = {
    seq: 0,
    counter: 0,
    legacy: new LegacySnapshotQueue<Snap>(capacity),
    ring: new SnapshotRing<Snap>(capacity),
    heardLegacy: '',
    heardRing: '',
  };
  env.legacy.onAdd((item, view) => (env.heardLegacy = `nghe #${item.seq}, lúc đó cuối mảng là ${show(view.slice(-1))}`));
  env.ring.onAdd((item, view) => (env.heardRing = `nghe #${item.seq}, lúc đó cuối mảng là ${show(view.slice(-1))}`));
  return env;
}


export default function SnapshotRingDemo() {
  const { lines, add, clear } = useLog();
  const env = useRef(setup(6));
  const [, setTick] = useState(0);

  function record(action: string) {
    const e = env.current;
    e.counter += action === 'tăng' ? 1 : -1;
    const snap: Snap = { seq: ++e.seq, action, state: e.counter };
    e.legacy.add(snap);
    e.ring.add(snap);
    setTick((t) => t + 1);
  }

  function resize(n: number) {
    env.current.legacy.setCapacity(n);
    env.current.ring.resize(n);
    add(`Đổi sức chứa thành ${n}`, 'muted');
    add(`Bản gốc còn: ${show(env.current.legacy.view())}`, 'warn');
    add(`Bản mới còn: ${show(env.current.ring.toArray())}`, 'ok');
    setTick((t) => t + 1);
  }

  const e = env.current;
  return (
    <div className='page'>
      <p className='hint'>
        Mỗi lần bấm Tăng hoặc Giảm là một action, debugger lưu snapshot trạng thái vào bộ nhớ có sức chứa giới hạn. Thu nhỏ sức chứa thì bản gốc cắt ở
        cuối mảng nên mất các snapshot mới nhất; phóng to thì cuối mảng là ô trống. Bản gốc còn báo cho người nghe trước khi lưu, nên người nghe chưa
        thấy snapshot vừa đến.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => record('tăng')}>
          Tăng
        </button>
        <button className='btn' onClick={() => record('giảm')}>
          Giảm
        </button>
        <button
          className='btn'
          onClick={() => {
            for (let i = 0; i < 10; i++) record('tăng');
          }}
        >
          Tăng 10 lần
        </button>
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => resize(3)}>
          Thu nhỏ còn 3
        </button>
        <button className='btn' onClick={() => resize(6)}>
          Về 6
        </button>
        <button className='btn' onClick={() => resize(9)}>
          Phóng to 9
        </button>
        <button
          className='btn'
          onClick={() => {
            env.current = setup(6);
            clear();
            setTick((t) => t + 1);
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Bộ đếm' value={e.counter} />
        <Stat label='Sức chứa (mới)' value={e.ring.capacity} />
      </div>
      <div className='log'>
        <div className='warn'>Bản gốc: {show(e.legacy.view())}</div>
        <div className='warn'>{e.heardLegacy && `Người nghe bản gốc: ${e.heardLegacy}`}</div>
        <div className='ok'>Bản mới: {show(e.ring.toArray())}</div>
        <div className='ok'>{e.heardRing && `Người nghe bản mới: ${e.heardRing}`}</div>
      </div>
      <Log lines={lines} />
    </div>
  );
}
