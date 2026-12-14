import { useRef, useState } from 'react';
import { DebugHistory, appendLog, identity, keyed, sparse, type State } from '../lib/debugHistory';
import { Stat } from './shared';

type Live = { state: string; position: number; stalls: number; segments: Record<string, string>; buffered: number[][] };
type Ev = { name: string; apply: (l: Live) => void; seg?: [string, string] };

const SCRIPT: Ev[] = [
  { name: 'tải manifest', apply: () => {} },
  { name: 'tải đoạn v1', apply: () => {}, seg: ['v1', 'đang tải'] },
  { name: 'xong đoạn v1', apply: (l) => l.buffered[0].push(0), seg: ['v1', 'đã tải'] },
  { name: 'bắt đầu phát', apply: (l) => ((l.state = 'playing'), (l.position = 1)) },
  { name: 'tải đoạn a1', apply: () => {}, seg: ['a1', 'đang tải'] },
  { name: 'phát tới 3 s', apply: (l) => (l.position = 3) },
  { name: 'nghẽn', apply: (l) => ((l.state = 'stalled'), (l.stalls += 1)) },
  { name: 'xong đoạn a1', apply: (l) => l.buffered[1].push(0), seg: ['a1', 'đã tải'] },
  { name: 'phát lại', apply: (l) => ((l.state = 'playing'), (l.position = 4)) },
  { name: 'tải đoạn v2', apply: () => {}, seg: ['v2', 'đang tải'] },
  { name: 'lỗi đoạn v2', apply: (l) => (l.state = 'error'), seg: ['v2', 'lỗi'] },
  { name: 'thử lại v2', apply: (l) => (l.state = 'stalled'), seg: ['v2', 'đang tải'] },
  { name: 'xong đoạn v2', apply: (l) => ((l.state = 'playing'), l.buffered[0].push(1)), seg: ['v2', 'đã tải'] },
  { name: 'phát tới 8 s', apply: (l) => (l.position = 8) },
];

function build(legacy: boolean) {
  const live: Live = { state: 'loading', position: 0, stalls: 0, segments: {}, buffered: [[], []] };
  const h = new DebugHistory({
    tracks: {
      state: identity('loading'),
      position: identity(0),
      stalls: sparse(0, { legacy }),
      segments: keyed('chưa tải'),
      buffered: appendLog(),
    },
    snapshot: () => live as unknown as State,
  });
  for (const ev of SCRIPT) {
    ev.apply(live);
    if (ev.seg) live.segments[ev.seg[0]] = ev.seg[1];
    // stalls chỉ có mặt từ lần nghẽn đầu, để thấy khác biệt của track sparse
    h.record(ev.name, {
      state: live.state,
      position: live.position,
      stalls: live.stalls > 0 ? live.stalls : undefined,
      segments: ev.seg,
      buffered: live.buffered.map((b) => b.slice()),
    });
  }
  h.freeze();
  return h;
}

export default function DebugHistoryDemo() {
  const [legacy, setLegacy] = useState(false);
  const ref = useRef(build(false));
  const [, force] = useState(0);
  const h = ref.current;
  const go = (f: () => number) => {
    f();
    force((n) => n + 1);
  };
  const s = h.state as unknown as Live;
  const cost = h.cost();
  return (
    <div className='page'>
      <p className='hint'>
        Trình phát giả ghi 14 sự kiện. Lùi, tiến hoặc nhảy tới giây thứ mấy để thấy trạng thái lúc đó được dựng lại từ các track. Bật lỗi
        gốc rồi lùi về trước lần nghẽn: số lần nghẽn vẫn hiện 1 thay vì 0.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => go(() => h.prev())}>Lùi một bước</button>
        <button className='btn' onClick={() => go(() => h.next())}>Tiến một bước</button>
        <button className='btn' onClick={() => go(() => h.goto(3, 8))}>Nhảy tới 3 s</button>
        <button className='btn' onClick={() => go(() => h.freeze())}>Về hiện tại</button>
        <button
          className={'btn' + (legacy ? ' active' : '')}
          onClick={() => {
            ref.current = build(!legacy);
            setLegacy(!legacy);
          }}
        >
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Bước' value={`${h.offset + 1}/${h.length}: ${h.eventName}`} />
        <Stat label='Trạng thái' value={s.state} />
        <Stat label='Vị trí' value={`${s.position} s`} />
        <Stat label='Số lần nghẽn' value={s.stalls} />
        <Stat label='Giá trị đã lưu' value={`${cost.tracked} (chụp toàn bộ: ${cost.naive})`} />
      </div>
      <div className='card'>
        <div>Đoạn: {Object.entries(s.segments ?? {}).map(([k, v]) => `${k} ${v}`).join(', ') || 'chưa có'}</div>
        <div className='muted'>
          Bộ đệm video: [{s.buffered?.[0]?.join(', ')}] · âm thanh: [{s.buffered?.[1]?.join(', ')}]
        </div>
      </div>
      <div className='card muted'>
        {h.events.map((e, i) => (
          <span key={i} style={{ fontWeight: i === h.offset ? 700 : 400, opacity: i > h.offset ? 0.5 : 1 }}>
            {i ? ' → ' : ''}
            {e}
          </span>
        ))}
      </div>
    </div>
  );
}
