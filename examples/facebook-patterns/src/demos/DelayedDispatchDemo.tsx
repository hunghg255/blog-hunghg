import { useRef, useState } from 'react';
import { DelayedDispatcher, type ThreadUpdate } from '../lib/delayedDispatch';
import { Log, Stat, useLog } from './shared';

type Msg = { thread: string; seq: number; text: string };

export default function DelayedDispatchDemo() {
  const { lines, add, clear } = useLog(40);
  const [legacy, setLegacy] = useState(false);
  const [store, setStore] = useState<Msg[]>([]);
  const [stats, setStats] = useState({ pending: 0, fetches: 0 });
  const seq = useRef(0);
  const d = useRef<DelayedDispatcher | null>(null);

  const sync = () => {
    const x = d.current;
    if (x) setStats({ pending: x.pendingCount(), fetches: x.fetchCount });
  };

  // Store cần chút thời gian cho mỗi cập nhật; 500 ms để thấy được thứ tự.
  const completeLater = (disp: DelayedDispatcher) =>
    setTimeout(() => {
      disp.modelUpdateCompleted();
      sync();
    }, 500);

  const build = (l: boolean) => {
    const disp: DelayedDispatcher = new DelayedDispatcher({
      legacy: l,
      fetchThread: (id) => add(`Chưa biết thread ${id}: nhờ tải thread về`, 'warn'),
      dispatch: (u: ThreadUpdate) => {
        setStore((s) => [...s, { thread: u.threadId, seq: u.seq, text: u.text ?? '' }]);
        add(`Đưa vào store: ${u.threadId} #${u.seq}`, 'ok');
        // Store xử lý xong thì báo "cập nhật xong", như sự kiện model-update-completed của bản gốc.
        completeLater(disp);
      },
      onDrop: (u, why) => add(`Bỏ ${u.threadId} #${u.seq} (${why})`, 'err'),
    });
    return disp;
  };
  const get = () => (d.current ??= build(legacy));

  const incoming = (thread: string, text: string) => () => {
    seq.current++;
    add(`Server đẩy về: ${thread} #${seq.current} "${text}"`, 'muted');
    get().handle({ threadId: thread, seq: seq.current, text });
    sync();
  };

  const threadArrives = (thread: string) => () => {
    add(`Thread ${thread} đã tải xong, có id client`, 'muted');
    const disp = get();
    disp.resolve(thread, 'client:' + thread);
    // Nạp thread vào store cũng là một lần cập nhật (giả định của demo).
    completeLater(disp);
    sync();
  };

  const reset = (l: boolean) => {
    d.current = null;
    seq.current = 0;
    setLegacy(l);
    setStore([]);
    setStats({ pending: 0, fetches: 0 });
    clear();
  };

  const ordered = (thread: string) => {
    const s = store.filter((m) => m.thread === thread).map((m) => m.seq);
    return s.every((v, i) => i === 0 || v > s[i - 1]);
  };

  return (
    <div className='page'>
      <p className='hint'>
        Server đẩy tin nhắn của một cuộc trò chuyện mà máy chưa tải (thread "T9"). Tin phải chờ thread về rồi mới vào store. Thử: bấm hai lần tin mới tới T9, rồi
        bấm thread về và có tin mới cùng lúc.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={incoming('T9', 'Chào bạn')}>
          Tin mới tới T9
        </button>
        <button className='btn' onClick={threadArrives('T9')}>
          Thread T9 tải xong
        </button>
        <button
          className='btn'
          onClick={() => {
            threadArrives('T9')();
            incoming('T9', 'Tin tới ngay sau khi thread về')();
          }}
        >
          Thread về và có tin mới cùng lúc
        </button>
        <button
          className='btn'
          onClick={() => {
            add('Tải thread T9 lỗi', 'err');
            get().fail('T9');
            sync();
          }}
        >
          Tải T9 lỗi
        </button>
        <button className='btn' onClick={incoming('T1', 'Tin của thread đã có')}>
          Tin tới T1 (đã có sẵn)
        </button>
        <button className='btn' onClick={threadArrives('T1')}>
          Đánh dấu T1 có sẵn
        </button>
      </div>
      <div className='toolbar'>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => reset(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Đang chờ' value={stats.pending} />
        <Stat label='Lần nhờ tải thread' value={stats.fetches} />
        <Stat label='T9 đúng thứ tự' value={ordered('T9') ? 'có' : 'không'} />
      </div>
      <div className='log'>
        {store.length === 0 ? <div className='muted'>Store chưa có tin.</div> : null}
        {store.map((m, i) => (
          <div key={i}>
            {m.thread} #{m.seq}: {m.text}
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
