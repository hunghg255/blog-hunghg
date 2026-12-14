import { useState } from 'react';
import {
  clampPartialDate,
  dayOptions,
  endExclusive,
  fieldNames,
  isComplete,
  monthOptions,
  upperBoundLegacy,
  yearOptions,
  type PartialDate,
} from '../lib/partialDate';
import { Log, Stat, useLog } from './shared';

const RANGES = {
  diff: { label: 'Khác năm', min: new Date(2018, 2, 15), max: new Date(2024, 8, 20) },
  same: { label: 'Cùng năm', min: new Date(2024, 2, 10), max: new Date(2024, 7, 20) },
};
type RangeKey = keyof typeof RANGES;

const fmtDate = (d: Date) => d.toLocaleDateString('vi-VN');
const fmtSec = (s: number | null) =>
  s == null ? '-' : new Date(s * 1000).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const fmtPart = (d: PartialDate) => `${d.day || '__'}/${d.month || '__'}/${d.year || '____'}`;

export default function PartialDateDemo() {
  const { lines, add, clear } = useLog(30);
  const [rangeKey, setRangeKey] = useState<RangeKey>('diff');
  const [value, setValue] = useState<PartialDate>({ year: 0, month: 0, day: 0 });
  const { min, max } = RANGES[rangeKey];

  function apply(raw: PartialDate, why: string) {
    const next = clampPartialDate(raw, min, max);
    const changed = next.year !== raw.year || next.month !== raw.month || next.day !== raw.day;
    add(`${why}: ${fmtPart(raw)} → ${fmtPart(next)}${changed ? ' (đã kẹp)' : ''}`, changed ? 'warn' : 'ok');
    setValue(next);
  }

  function changeRange(k: RangeKey) {
    setRangeKey(k);
    const r = RANGES[k];
    const next = clampPartialDate(value, r.min, r.max);
    add(`đổi khoảng sang ${fmtDate(r.min)}–${fmtDate(r.max)}: ${fmtPart(value)} → ${fmtPart(next)}`, 'muted');
    setValue(next);
  }

  // Ô chọn không cắt theo min/max để thấy được phép kẹp (bộ chọn thật nên dùng monthOptions/dayOptions).
  const years = Array.from({ length: 13 }, (_, i) => 2015 + i);
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  const names = fieldNames('birthday');
  const sel = (k: keyof PartialDate, opts: number[], label: string) => (
    <label>
      {label}{' '}
      <select name={names[k]} value={value[k]} onChange={(e) => apply({ ...value, [k]: Number(e.target.value) }, `chọn ${label.toLowerCase()}`)}>
        <option value={0}>--</option>
        {opts.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className='page'>
      <p className='hint'>
        Ba ô chọn cho phép điền dần. Mỗi lần đổi, giá trị được kẹp vào khoảng {fmtDate(min)}–{fmtDate(max)}. Chuyển sang khoảng
        cùng năm rồi bấm thử để thấy lỗi của bản gốc: giới hạn trên không được áp dụng.
      </p>
      <div className='toolbar'>
        {(Object.keys(RANGES) as RangeKey[]).map((k) => (
          <button key={k} className={'btn' + (k === rangeKey ? ' active' : '')} onClick={() => changeRange(k)}>
            {RANGES[k].label}
          </button>
        ))}
        <button className='btn' onClick={() => apply({ year: 2024, month: 11, day: 25 }, 'thử 25/11/2024')}>Thử 25/11/2024</button>
        <button className='btn' onClick={() => apply({ year: 2023, month: 2, day: 31 }, 'thử 31/2/2023')}>Thử 31/2/2023</button>
        <button className='btn' onClick={() => apply({ ...value, month: 0 }, 'bỏ tháng')}>Bỏ tháng</button>
        <button className='btn' onClick={() => apply({ year: 0, month: 0, day: 0 }, 'xoá hết')}>Xoá hết</button>
      </div>
      <div className='toolbar'>
        {sel('day', days, 'Ngày')}
        {sel('month', months, 'Tháng')}
        {sel('year', years, 'Năm')}
      </div>
      <div className='stats'>
        <Stat label='Giá trị' value={fmtPart(value)} />
        <Stat label='Đủ ba ô' value={isComplete(value) ? 'có' : 'chưa'} />
        <Stat label='Mốc trên kiểu gốc' value={fmtSec(upperBoundLegacy(value))} />
        <Stat label='Mốc loại trừ' value={fmtSec(endExclusive(value))} />
      </div>
      <div className='card'>
        <div className='muted'>Lựa chọn đúng nên có (đã cắt theo min/max):</div>
        <div>Năm: {yearOptions(min, max).join(', ')}</div>
        <div>Tháng: {monthOptions(value.year, min, max).join(', ') || '-'}</div>
        <div>Ngày: {dayOptions(value.year, value.month, min, max).join(', ') || '-'}</div>
        <div className='muted'>Tên ô form: {names.day}, {names.month}, {names.year}</div>
      </div>
      <button className='btn' onClick={clear}>Xoá nhật ký</button>
      <Log lines={lines} />
    </div>
  );
}
