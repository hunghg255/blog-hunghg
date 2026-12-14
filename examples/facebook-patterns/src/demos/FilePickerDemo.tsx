import { useEffect, useRef, useState } from 'react';
import { attachFilePicker, matchesAccept, newSimInput, simulatePick, type ResetStrategy, type SimInput } from '../lib/filePicker';
import { Log, Stat, useLog } from './shared';

const ACCEPT = 'image/*,.heic';
const STRATEGIES: { id: ResetStrategy; label: string }[] = [
  { id: 'keep', label: 'Không làm gì' },
  { id: 'clone', label: 'Thay bằng clone (bản gốc)' },
  { id: 'clear-value', label: "value = '' (bản mới)" },
];
const PICKS: { label: string; names: string[] }[] = [
  { label: 'Chọn a.jpg', names: ['a.jpg'] },
  { label: 'Chọn lại a.jpg', names: ['a.jpg'] },
  { label: 'Chọn b.png', names: ['b.png'] },
  { label: 'Bấm Huỷ', names: [] },
];
const SAMPLE_FILES = [
  { name: 'beach.JPG', type: 'image/jpeg' },
  { name: 'IMG_0042.HEIC', type: '' },
  { name: 'scan.pdf', type: 'application/pdf' },
  { name: 'clip.mp4', type: 'video/mp4' },
  { name: '.heic', type: '' },
];

export default function FilePickerDemo() {
  const { lines, add, clear } = useLog();
  const input = useRef<HTMLInputElement>(null);
  const [picks, setPicks] = useState(0);
  const [sims, setSims] = useState<Record<ResetStrategy, SimInput>>({
    keep: newSimInput(),
    clone: newSimInput(),
    'clear-value': newSimInput(),
  });
  const [events, setEvents] = useState<Record<ResetStrategy, number>>({ keep: 0, clone: 0, 'clear-value': 0 });

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    return attachFilePicker(el, {
      onPick: ({ accepted, rejected }) => {
        setPicks((n) => n + 1);
        add(`Nhận change: ${accepted.map((f) => f.name).join(', ') || '(không tệp hợp lệ)'}`, 'ok');
        if (rejected.length) add(`Bỏ vì không khớp accept: ${rejected.map((f) => f.name).join(', ')}`, 'warn');
      },
      onCancel: () => add('Người dùng bấm Huỷ', 'muted'),
    });
  }, [add]);

  const sim = (names: string[], label: string) => {
    const nextSims = { ...sims };
    const nextEvents = { ...events };
    const parts: string[] = [];
    for (const s of STRATEGIES) {
      const out = simulatePick(sims[s.id], names, s.id);
      nextSims[s.id] = out.input;
      if (out.event === 'change') nextEvents[s.id]++;
      parts.push(`${s.label}: ${out.event ?? 'không có sự kiện'}`);
    }
    setSims(nextSims);
    setEvents(nextEvents);
    add(`${label} → ${parts.join(' · ')}`, 'muted');
  };

  return (
    <div className='page'>
      <p className='hint'>
        Ô thật bên dưới dùng bản viết lại (accept = &quot;{ACCEPT}&quot;). Chọn một ảnh, rồi chọn lại đúng ảnh đó: vẫn nhận change.
        Phần mô phỏng so ba cách xử lý sau mỗi lần chọn.
      </p>
      <div className='toolbar'>
        <label className='btn'>
          Thêm ảnh…
          <input ref={input} type='file' accept={ACCEPT} multiple style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
        </label>
        <span className='muted'>Đã nhận {picks} lần change</span>
      </div>
      <div className='toolbar'>
        {PICKS.map((p) => (
          <button key={p.label} className='btn' onClick={() => sim(p.names, p.label)}>
            {p.label}
          </button>
        ))}
        <button
          className='btn'
          onClick={() => {
            setSims({ keep: newSimInput(), clone: newSimInput(), 'clear-value': newSimInput() });
            setEvents({ keep: 0, clone: 0, 'clear-value': 0 });
            clear();
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        {STRATEGIES.map((s) => (
          <Stat key={s.id} label={s.label} value={`${events[s.id]} change, ${sims[s.id].elements} phần tử`} />
        ))}
      </div>
      <div className='log'>
        {SAMPLE_FILES.map((f) => (
          <div key={f.name} className={matchesAccept(f, ACCEPT) ? 'ok' : 'warn'}>
            {f.name} (type &quot;{f.type || 'rỗng'}&quot;): {matchesAccept(f, ACCEPT) ? 'khớp accept' : 'không khớp'}
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
