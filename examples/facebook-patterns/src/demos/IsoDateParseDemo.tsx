import { useState } from 'react';
import { legacyParseIsoDate, parseIso, parseIsoDate } from '../lib/isoDateParse';
import { Stat } from './shared';

const SAMPLES = [
  '2026-12-14T10:00:01.13Z',
  '2026-1-5',
  '2026-02-30',
  '2026-12-14 10:30:00+07:00',
  '2026-12-14T10:00',
  '20261214T103000+0700',
  '2026-12-14T24:00:00Z',
];

const show = (d: Date | null) => (d && !Number.isNaN(d.getTime()) ? d.toISOString() : 'không hợp lệ');

export default function IsoDateParseDemo() {
  const [text, setText] = useState(SAMPLES[0]);
  const [assume, setAssume] = useState(false);
  const opts = assume ? { assumeOffsetMinutes: 420 } : {};

  const parts = parseIso(text);
  const fixed = parts ? parseIsoDate(text, opts) : null;
  const fixedText = !parts ? 'không hợp lệ' : fixed ? show(fixed) : 'thiếu múi giờ (không đoán)';
  const differs = SAMPLES.filter((s) => {
    const a = show(legacyParseIsoDate(s));
    const p = parseIso(s);
    const b = p ? parseIsoDate(s, opts) : null;
    return a !== (b ? show(b) : 'x');
  }).length;

  return (
    <div className='page'>
      <p className='hint'>
        Đọc chuỗi ngày giờ ISO 8601 từ API. Gõ vào ô hoặc bấm các mẫu. Kết quả ghi theo UTC.
      </p>
      <div className='toolbar'>
        <input className='btn' aria-label='Chuỗi ngày giờ' value={text} onChange={(e) => setText(e.target.value)} />
        <button className={'btn' + (assume ? ' active' : '')} onClick={() => setAssume((v) => !v)}>
          {assume ? 'Thiếu múi thì coi là +07:00' : 'Thiếu múi thì không đoán'}
        </button>
      </div>
      <div className='toolbar'>
        {SAMPLES.map((s) => (
          <button key={s} className={'btn' + (text === s ? ' active' : '')} onClick={() => setText(s)}>
            {s}
          </button>
        ))}
      </div>
      <div className='log'>
        <div className={show(legacyParseIsoDate(text)) === fixedText ? undefined : 'warn'}>
          Gốc: {show(legacyParseIsoDate(text))}
        </div>
        <div className={parts ? 'ok' : 'err'}>Mới: {fixedText}</div>
        {parts && (
          <div className='muted'>
            Thành phần: {parts.year}-{parts.month}-{parts.day} {parts.hour}:{parts.minute}:{parts.second}.
            {String(parts.millisecond).padStart(3, '0')} lệch{' '}
            {parts.offsetMinutes === null ? 'không ghi' : `${parts.offsetMinutes} phút`}
          </div>
        )}
      </div>
      <div className='stats'>
        <Stat label='Mẫu đọc khác nhau' value={`${differs}/${SAMPLES.length}`} />
      </div>
    </div>
  );
}
