import { useMemo, useState } from 'react';
import { add, compare, date, daysInMonth, toISO, type LocalDate } from '../lib/calendarPeriod';
import {
  clickDay,
  COMPARE_LABELS,
  compareInterval,
  formatInterval,
  PRESETS,
  resolvePreset,
  shiftMonthsNaive,
  todayIn,
  validate,
  type CompareName,
  type Interval,
  type PresetName,
} from '../lib/dateRangePresets';
import { Stat } from './shared';

const inside = (d: LocalDate, i: Interval | null) => !!i && compare(d, i.start) >= 0 && compare(d, i.end) < 0;

export default function DateRangePresetsDemo() {
  const realToday = useMemo(() => todayIn('Asia/Ho_Chi_Minh'), []);
  const [today, setToday] = useState<LocalDate>(realToday);
  const [preset, setPreset] = useState<PresetName | 'custom'>('last_7_days');
  const [custom, setCustom] = useState<Interval | null>(null);
  const [cmp, setCmp] = useState<CompareName>('previous_period');
  const [naive, setNaive] = useState(false);

  // preset lưu bằng tên, khoảng ngày tính lại từ "hôm nay" mỗi lần render
  const range = preset === 'custom' ? custom : resolvePreset(preset, today);
  const months = cmp === 'previous_month' ? -1 : cmp === 'previous_quarter' ? -3 : cmp === 'previous_year' ? -12 : 0;
  const compared = range ? (naive && months ? shiftMonthsNaive(range, months) : compareInterval(cmp, range)) : null;
  const valid = validate(range);
  const month = range ? range.start : today;
  const first = date(month.year, month.month, 1);
  const offset = (new Date(Date.UTC(first.year, first.month - 1, 1)).getUTCDay() + 6) % 7;

  return (
    <div className='page'>
      <p className='hint'>
        Khoảng ngày nửa mở [đầu, cuối). Preset được lưu bằng tên: đổi "hôm nay" và khoảng ngày tự tính lại. Bấm lịch để chọn tay. Thử 30/3 → 30/3 với "Tháng trước" và
        bật "lùi thẳng hai đầu".
      </p>
      <div className='toolbar'>
        {(Object.keys(PRESETS) as PresetName[]).map((p) => (
          <button key={p} className={'btn' + (preset === p ? ' primary' : '')} onClick={() => setPreset(p)}>
            {PRESETS[p].label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <label>
          Hôm nay là <input type='date' value={toISO(today)} onChange={(e) => e.target.value && setToday(date(+e.target.value.slice(0, 4), +e.target.value.slice(5, 7), +e.target.value.slice(8, 10)))} />
        </label>
        <label>
          So với{' '}
          <select value={cmp} onChange={(e) => setCmp(e.target.value as CompareName)}>
            {(Object.keys(COMPARE_LABELS) as CompareName[]).map((c) => (
              <option key={c} value={c}>
                {COMPARE_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={naive} onChange={(e) => setNaive(e.target.checked)} /> lùi thẳng hai đầu (như bản gốc)
        </label>
        <button
          className='btn'
          onClick={() => {
            setPreset('custom');
            setCustom({ start: date(2026, 3, 30), end: date(2026, 3, 31) });
            setCmp('previous_month');
          }}
        >
          Ca 30/3
        </button>
      </div>
      <div className='card'>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, textAlign: 'center' }}>
          {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
            <div key={d} className='muted'>
              {d}
            </div>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <div key={'x' + i} />
          ))}
          {Array.from({ length: daysInMonth(first.year, first.month) }, (_, i) => {
            const d = add(first, { day: i });
            const inA = inside(d, range);
            const inB = inside(d, compared);
            return (
              <button
                key={i}
                className={'btn' + (inA ? ' primary' : '')}
                style={{ padding: '4px 0', outline: inB ? '2px dashed #fcd34d' : undefined, fontWeight: compare(d, today) === 0 ? 700 : 400 }}
                onClick={() => {
                  setPreset('custom');
                  setCustom(clickDay(range, d));
                }}
              >
                {d.day}
              </button>
            );
          })}
        </div>
        <div className='muted' style={{ marginTop: 6 }}>
          Tháng {first.month}/{first.year}. Nền xanh là khoảng chọn, viền vàng là khoảng so sánh (nếu cùng tháng).
        </div>
      </div>
      <div className='stats'>
        <Stat label='Khoảng chọn' value={range ? formatInterval(range) : 'chưa chọn'} />
        <Stat label={COMPARE_LABELS[cmp]} value={compared ? <span className={naive && compare(compared.start, compared.end) >= 0 ? 'err' : ''}>{formatInterval(compared)}</span> : '…'} />
        <Stat label='Hợp lệ' value={valid.ok ? <span className='ok'>có</span> : <span className='warn'>{valid.message}</span>} />
      </div>
    </div>
  );
}
