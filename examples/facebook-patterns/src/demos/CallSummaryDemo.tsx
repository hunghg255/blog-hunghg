import { useRef, useState } from 'react';
import { CallSummary, SummaryStore, mean, restoreOrCreate, type Clocks, type KV } from '../lib/callSummary';
import { Log, Stat, useLog } from './shared';

/** localStorage giả, có thể cài một lần "tab khác ghi xen" giữa lúc đọc và lúc ghi. */
class FakeKV implements KV {
  map = new Map<string, string>();
  private armed = 0;
  arm() {
    this.armed = 2;
  }
  getItem(k: string) {
    if (this.armed > 0 && --this.armed === 0) {
      const t = JSON.parse(this.map.get(k) ?? '{}');
      t['999:tab-khac'] = { t: 0, d: '{}' };
      this.map.set(k, JSON.stringify(t));
    }
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
}

const START = Date.UTC(2026, 11, 14, 3, 0, 0);

export default function CallSummaryDemo() {
  const { lines, add, clear } = useLog(40);
  const [, force] = useState(0);
  const refresh = () => force((n) => n + 1);
  const t = useRef({ wall: START, mono: 0, pageOpen: false, sent: 0 });
  const clocks: Clocks = { wall: () => t.current.wall, mono: () => t.current.mono };
  const kv = useRef(new FakeKV());
  const storeRef = useRef<SummaryStore | null>(null);
  if (!storeRef.current)
    storeRef.current = new SummaryStore({ kv: kv.current, clocks, onError: (m) => add(`kho: ${m}`, 'warn'), schedule: (fn) => setTimeout(fn, 300) });
  const store = storeRef.current;
  const summary = useRef<CallSummary | null>(null);
  const s = summary.current;

  function advance(ms: number) {
    t.current.wall += ms;
    if (t.current.pageOpen) t.current.mono += ms;
  }
  function save(why: string) {
    if (!s) return;
    const ok = s.save(store);
    add(ok ? `lưu (${why})` : `không lưu: bản tóm tắt quá 5 phút chưa ghi`, ok ? 'muted' : 'warn');
  }
  function open(label: string) {
    t.current.pageOpen = true;
    t.current.mono = 0;
    const r = restoreOrCreate(store, { peerId: '1001', callId: 'c42', isCaller: true, clocks });
    r.summary.popupOpened();
    summary.current = r.summary;
    add(`${label}: ${r.restored ? 'lấy lại bản đã lưu' : 'tạo bản mới'}, lần mở thứ ${r.summary.openCount}`, r.restored ? 'ok' : undefined);
    r.summary.save(store);
    refresh();
  }
  function step(label: string, fn: (s: CallSummary) => boolean | void) {
    if (!s) return add('chưa mở cửa sổ gọi', 'warn');
    advance(800);
    const first = fn(s);
    add(first === false ? `${label}: mốc đã có, bỏ qua` : label, first === false ? 'muted' : undefined);
    save(label);
    refresh();
  }

  const raw = store.raw();
  const jitter = s?.stats.jitter;
  return (
    <div className='page'>
      <p className='hint'>
        Cửa sổ gọi có thể bị tải lại hoặc đóng ngang. Bản tóm tắt nằm trong localStorage giả bên dưới: tải lại thì lấy lại và cộng
        dồn thời gian gọi, đóng hẳn thì để lại bản mồ côi cho lần mở trang sau gửi đi.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => open('mở cửa sổ gọi')}>Mở cửa sổ gọi</button>
        <button className='btn' onClick={() => step('gửi offer', (x) => x.signal('sent', 'offer', false))}>Gửi offer</button>
        <button className='btn' onClick={() => step('gửi lại offer', (x) => x.signal('sent', 'offer', true))}>Gửi lại offer</button>
        <button className='btn' onClick={() => step('nhận answer', (x) => x.signal('recv', 'answer', false))}>Nhận answer</button>
        <button className='btn' onClick={() => step('kết nối', (x) => x.mark('connected'))}>Kết nối</button>
        <button className='btn' onClick={() => step('mẫu jitter', (x) => x.sample('jitter', Math.round(10 + Math.random() * 40)))}>Mẫu jitter</button>
      </div>
      <div className='toolbar'>
        <button
          className='btn'
          onClick={() => {
            if (!s) return;
            add('tải lại cửa sổ: đồng hồ đơn điệu về 0', 'muted');
            advance(1500);
            open('mở lại');
          }}
        >
          Tải lại cửa sổ
        </button>
        <button
          className='btn'
          onClick={() => {
            summary.current = null;
            t.current.pageOpen = false;
            add('đóng cửa sổ giữa cuộc gọi, không kịp gửi', 'warn');
            refresh();
          }}
        >
          Đóng cửa sổ
        </button>
        <button
          className='btn'
          onClick={() => {
            advance(4 * 60_000);
            add('tua 4 phút');
            refresh();
          }}
        >
          Tua 4 phút
        </button>
        <button
          className='btn'
          onClick={() => {
            const n = store.flushOrphans((o) => add(`gửi bản mồ côi ${o.key}: ${Object.keys(o.marks).join(', ')}`, 'ok'));
            t.current.sent += n;
            add(n ? `mở trang lần sau: gửi ${n} bản` : 'mở trang lần sau: chưa có bản nào quá 3 phút', n ? 'ok' : 'muted');
            refresh();
          }}
        >
          Mở trang lần sau
        </button>
        <button
          className='btn'
          onClick={() => {
            kv.current.arm();
            add('lần ghi kế tiếp sẽ bị tab khác ghi xen', 'muted');
          }}
        >
          Tab khác ghi xen
        </button>
        <button
          className='btn'
          onClick={() => {
            kv.current.map.clear();
            summary.current = null;
            t.current = { wall: START, mono: 0, pageOpen: false, sent: 0 };
            clear();
            refresh();
          }}
        >
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Thời gian gọi' value={s ? `${(s.callTime() / 1000).toFixed(1)} s` : '-'} />
        <Stat label='Mốc' value={s ? Object.entries(s.marks).map(([k, v]) => `${k}@${v}`).join(' ') : '-'} />
        <Stat label='Jitter' value={jitter ? `${jitter.count} mẫu, tb ${mean(jitter).toFixed(1)}, max ${jitter.max}` : '-'} />
        <Stat label='Trong kho' value={Object.keys(raw).join(', ') || 'trống'} />
        <Stat label='Đã gửi' value={t.current.sent} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
