import { useState } from 'react';
import { formatClock, legacyFormat, legacyParse, parseClock, type ClockStyle } from '../lib/captionTime';
import { Stat } from './shared';

const MOMENTS = [
  { label: 'Câu đầu', ms: 1234.6 },
  { label: 'Phút thứ 59', ms: 59 * 60000 + 59999 },
  { label: '1 giờ 2 phút 5 giây', ms: 3725000 },
  { label: 'Livestream 25 giờ', ms: 25 * 3600000 + 5000 },
];

const INPUTS = ['01:02.500', '1:02.5', '1:75.0', '1:02:03.000', ':.', '00:00.000', 'abc'];

const STYLES: { style: ClockStyle; label: string }[] = [
  { style: 'mm:ss.mmm', label: 'mm:ss.mmm' },
  { style: 'srt', label: 'SRT' },
  { style: 'vtt', label: 'WebVTT' },
];

export default function CaptionTimeDemo() {
  const [style, setStyle] = useState<ClockStyle>('mm:ss.mmm');
  const [text, setText] = useState('1:02.5');

  const legacyValue = legacyParse(text);
  const fixedValue = parseClock(text);
  const wrong = MOMENTS.filter((m) => legacyFormat(m.ms, style) !== formatClock(m.ms, style)).length;

  return (
    <div className='page'>
      <p className='hint'>
        Trình sửa phụ đề: hiện mốc thời gian của từng câu và cho gõ lại mốc. Chọn kiểu hiển thị, rồi gõ thử vào ô hoặc
        bấm các mẫu có sẵn.
      </p>
      <div className='toolbar'>
        {STYLES.map((s) => (
          <button key={s.style} className={'btn' + (style === s.style ? ' active' : '')} onClick={() => setStyle(s.style)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className='log'>
        {MOMENTS.map((m) => {
          const a = legacyFormat(m.ms, style);
          const b = formatClock(m.ms, style);
          return (
            <div key={m.label} className={a === b ? undefined : 'warn'}>
              {m.label}: gốc {a} · mới {b}
            </div>
          );
        })}
      </div>
      <div className='toolbar'>
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label='Mốc thời gian' className='btn' />
        {INPUTS.map((s) => (
          <button key={s} className={'btn' + (text === s ? ' active' : '')} onClick={() => setText(s)}>
            {s}
          </button>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Mốc hiển thị sai (gốc)' value={wrong} />
        <Stat label='Gốc đọc được (ms)' value={legacyValue} />
        <Stat label='Mới đọc được (ms)' value={fixedValue === null ? 'không hợp lệ' : fixedValue} />
      </div>
    </div>
  );
}
