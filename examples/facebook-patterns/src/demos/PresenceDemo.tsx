import { useEffect, useMemo, useRef, useState } from 'react';
import { createPresence, shortLastActive } from '../lib/presence';
import { Log, Stat, useLog } from './shared';

const CUTOFF = 20; // giây, thay cho vài phút ở bản thật để kịp nhìn thấy
const PEOPLE = [
  { id: '1', name: 'Lan', ago: 3 },
  { id: '2', name: 'Hùng', ago: 12 },
  { id: '3', name: 'Mai', ago: 18 },
  { id: '4', name: 'Tuấn', ago: 400 },
  { id: '5', name: 'Bà ngoại', ago: 7200 },
];

export default function PresenceDemo() {
  const { lines, add } = useLog(30);
  const hidden = useRef(new Set<string>());
  const [changes, setChanges] = useState(0);
  const [, tick] = useState(0);
  const presence = useMemo(() => createPresence({ activeCutoff: CUTOFF, allows: (id) => !hidden.current.has(id) }), []);

  useEffect(() => {
    const unsub = presence.subscribe((ids) => {
      setChanges((c) => c + 1);
      add(`báo "change" một lần cho ${ids.length} người: ${ids.map((id) => PEOPLE.find((p) => p.id === id)?.name).join(', ')}`);
    });
    const now = Date.now() / 1000;
    presence.updateLastActive(Object.fromEntries(PEOPLE.map((p) => [p.id, now - p.ago])));
    // chỉ để vẽ lại đồng hồ đếm ngược; trạng thái tự đổi nhờ hẹn giờ riêng của từng người
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => {
      clearInterval(t);
      unsub();
      presence.dispose();
    };
  }, [presence, add]);

  const now = Date.now() / 1000;

  return (
    <div className='page'>
      <p className='hint'>
        Ngưỡng online ở đây là {CUTOFF} giây. Mỗi người đang online có một hẹn giờ riêng tới đúng lúc vượt ngưỡng, nên chấm xanh tự tắt mà không cần quét danh
        sách. Bấm "đang gõ" để thấy tín hiệu phụ bật lại chấm xanh, và thử gửi một bản tin cũ đến muộn: lần hoạt động cuối không bị kéo lùi.
      </p>
      <div className='stats'>
        <Stat label='Đang online' value={presence.onlineIds().length} />
        <Stat label='Hẹn giờ đang chạy' value={presence.pendingTimers().length} />
        <Stat label='Lần báo change' value={changes} />
      </div>
      <div className='card'>
        {PEOPLE.map((p) => {
          const st = presence.get(p.id);
          const last = presence.lastActive(p.id);
          const left = Math.max(0, CUTOFF - (now - last));
          return (
            <div key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: st === 'active' ? '#34d399' : '#555', display: 'inline-block' }} />
              <b style={{ width: 80 }}>{p.name}</b>
              <span className='muted' style={{ width: 150 }}>
                {st === 'active' ? `tắt sau ${left.toFixed(1)}s` : hidden.current.has(p.id) ? 'đã ẩn trạng thái' : `hoạt động ${shortLastActive(last, now) ?? 'lâu rồi'} trước`}
              </span>
              <button
                className='btn'
                onClick={() => {
                  presence.markActive(p.id, 'typing');
                  add(`${p.name} đang gõ: coi như vừa hoạt động`, 'ok');
                }}
              >
                đang gõ
              </button>
              <button
                className='btn'
                onClick={() => {
                  const before = presence.lastActive(p.id);
                  presence.updateLastActive({ [p.id]: Date.now() / 1000 - 3600 });
                  add(`bản tin cũ (1 giờ trước) cho ${p.name}: ${presence.lastActive(p.id) === before ? 'bị bỏ qua' : 'đã nhận'}`, 'warn');
                }}
              >
                bản tin cũ
              </button>
              <button
                className='btn'
                onClick={() => {
                  if (hidden.current.has(p.id)) hidden.current.delete(p.id);
                  else hidden.current.add(p.id);
                  tick((n) => n + 1);
                }}
              >
                {hidden.current.has(p.id) ? 'hiện trạng thái' : 'ẩn trạng thái'}
              </button>
            </div>
          );
        })}
      </div>
      <Log lines={lines} />
    </div>
  );
}
