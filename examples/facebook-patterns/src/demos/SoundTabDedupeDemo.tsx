import { useMemo, useRef, useState } from 'react';
import { createSoundSync, type KeyValueStore, type PlayResult } from '../lib/soundTabDedupe';
import { Log, Stat, useLog } from './shared';
import './SoundTabDedupeDemo.css';

type KeyMode = 'second' | 'message';

/**
 * Một localStorage giả dùng chung cho mọi "tab" trong demo. Khi `frozen` được đặt,
 * mọi lần đọc trả về bản chụp cũ: giống các tab cùng đọc trước khi tab nào kịp ghi.
 */
function sharedStore() {
  const m = new Map<string, string>();
  let frozen: string | null | undefined;
  const s: KeyValueStore & { raw: () => string; freeze: (on: boolean) => void } = {
    getItem: (k) => (frozen !== undefined && k === 'app_sounds_playing' ? frozen : (m.get(k) ?? null)),
    setItem: (k, v) => void m.set(k, v),
    raw: () => m.get('app_sounds_playing') ?? '[]',
    freeze: (on) => {
      frozen = on ? (m.get('app_sounds_playing') ?? null) : undefined;
    },
  };
  return s;
}

let audioCtx: AudioContext | null = null;
function beep(freq: number) {
  try {
    audioCtx ??= new AudioContext();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.08, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.25);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + 0.25);
  } catch {
    // không có Web Audio: chỉ nháy hình
  }
}

const TAB_NAMES = ['Bảng tin', 'Messenger', 'Nhóm', 'Trang cá nhân'];

export default function SoundTabDedupeDemo() {
  const { lines, add } = useLog(30);
  const [tabCount, setTabCount] = useState(3);
  const [sync, setSync] = useState(true);
  const [mode, setMode] = useState<KeyMode>('message');
  const [race, setRace] = useState(false);
  const [sound, setSound] = useState(false);
  const [flash, setFlash] = useState<Record<number, number>>({});
  const [dings, setDings] = useState(0);
  const [events, setEvents] = useState(0);
  const [storeView, setStoreView] = useState('[]');
  const store = useRef(sharedStore()).current;
  const msgId = useRef(0);

  const tabs = useMemo(
    () =>
      Array.from({ length: 4 }, (_, i) =>
        createSoundSync({
          storage: store,
          play: () => {
            setDings((d) => d + 1);
            setFlash((f) => ({ ...f, [i]: (f[i] ?? 0) + 1 }));
            if (sound) beep(660 + i * 110);
          },
        }),
      ),
    [store, sound],
  );

  const deliver = () => {
    const id = ++msgId.current;
    setEvents((e) => e + 1);
    const key = mode === 'message' ? `msg:${id}` : undefined;
    const results: PlayResult[] = [];
    if (!sync) {
      for (let i = 0; i < tabCount; i++) {
        setDings((d) => d + 1);
        setFlash((f) => ({ ...f, [i]: (f[i] ?? 0) + 1 }));
        if (sound) beep(660 + i * 110);
        results.push('played-unsynced');
      }
    } else if (race) {
      // mọi tab đọc danh sách trước khi tab nào kịp ghi: chỗ hở của kiểu "đọc rồi ghi"
      store.freeze(true);
      for (let i = 0; i < tabCount; i++) results.push(tabs[i].play('/sounds/ding.mp3', key));
      store.freeze(false);
    } else {
      for (let i = 0; i < tabCount; i++) results.push(tabs[i].play('/sounds/ding.mp3', key));
    }
    setStoreView(store.raw());
    const played = results.filter((r) => r !== 'skipped').length;
    add(
      `Tin #${id} tới ${tabCount} tab: ${played} tab kêu, ${tabCount - played} tab im` + (race && sync ? ' (đọc xen kẽ)' : ''),
      played === 1 ? 'ok' : 'warn',
    );
  };

  const deliverTwoSameSecond = () => {
    if (mode !== 'second') return;
    const results = [tabs[0].play('/sounds/ding.mp3'), tabs[0].play('/sounds/ding.mp3')];
    setEvents((e) => e + 2);
    setStoreView(store.raw());
    add(`Hai tin khác nhau trong cùng một giây, một tab: ${results.join(', ')}`, results.includes('skipped') ? 'warn' : 'ok');
  };

  return (
    <div className='page std-demo'>
      <p className='hint'>
        Mỗi ô là một tab đang mở trang. Bấm "Tin nhắn mới" để mọi tab cùng nhận một sự kiện. Có đồng bộ thì chỉ một tab kêu.
      </p>
      <div className='toolbar'>
        <label>
          Số tab{' '}
          <select value={tabCount} onChange={(e) => setTabCount(+e.target.value)}>
            {[2, 3, 4].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={sync} onChange={(e) => setSync(e.target.checked)} />
          Đồng bộ qua localStorage
        </label>
        <label>
          Khoá{' '}
          <select value={mode} onChange={(e) => setMode(e.target.value as KeyMode)}>
            <option value='message'>theo id tin nhắn</option>
            <option value='second'>đường dẫn + giây (mặc định của Facebook)</option>
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={race} onChange={(e) => setRace(e.target.checked)} />
          Các tab đọc cùng lúc
        </label>
        <label className='switch'>
          <input type='checkbox' checked={sound} onChange={(e) => setSound(e.target.checked)} />
          Phát tiếng thật
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={deliver}>
          Tin nhắn mới
        </button>
        <button className='btn' onClick={deliverTwoSameSecond} disabled={mode !== 'second'}>
          Hai tin trong cùng một giây
        </button>
      </div>
      <div className='std-tabs'>
        {Array.from({ length: tabCount }, (_, i) => (
          <div key={i} className='std-tab'>
            <div className='std-tabbar'>
              <span className='std-dot' />
              {TAB_NAMES[i]}
            </div>
            <div key={flash[i] ?? 0} className={`std-bell ${flash[i] ? 'ring' : ''}`}>
              {flash[i] ?? 0} lần kêu
            </div>
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='sự kiện' value={events} />
        <Stat label='lần kêu' value={dings} />
      </div>
      <p className='hint'>
        localStorage (khoá vừa phát, giữ 5): <code>{storeView}</code>
      </p>
      <Log lines={lines} />
    </div>
  );
}
