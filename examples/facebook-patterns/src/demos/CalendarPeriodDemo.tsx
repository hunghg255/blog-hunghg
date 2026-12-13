import { useState } from 'react';
import { add, between, formatPeriod, measure, parseISODate, toISO, type LocalDate, type Unit } from '../lib/calendarPeriod';
import { Stat } from './shared';

const CASES: [string, string, string][] = [
  ['31/1 → 28/2', '2025-01-31', '2025-02-28'],
  ['31/1 → 1/3', '2025-01-31', '2025-03-01'],
  ['29/2 → 28/2 năm sau', '2024-02-29', '2025-02-28'],
  ['Qua ngày đổi giờ ở Mỹ', '2025-03-08', '2025-03-10'],
  ['Sinh nhật', '1995-08-31', '2026-12-14'],
];

function safe(s: string): LocalDate | null {
  try {
    return parseISODate(s);
  } catch {
    return null;
  }
}

function naiveMonths(a: LocalDate, b: LocalDate) {
  // cách hay gặp: hiệu tháng, không xét ngày
  return (b.year - a.year) * 12 + (b.month - a.month);
}

function jsAddMonth(d: LocalDate, n: number) {
  const t = new Date(Date.UTC(d.year, d.month - 1 + n, d.day));
  return t.toISOString().slice(0, 10);
}

export default function CalendarPeriodDemo() {
  const [from, setFrom] = useState('2025-01-31');
  const [to, setTo] = useState('2025-03-01');
  const [withWeeks, setWithWeeks] = useState(false);
  const a = safe(from);
  const b = safe(to);
  const units: Unit[] = withWeeks ? ['year', 'month', 'week', 'day'] : ['year', 'month', 'day'];

  return (
    <div className='page'>
      <p className='hint'>
        "Bao nhiêu tháng" giữa hai ngày không phải phép trừ. Cộng tháng phải kẹp về cuối tháng (31/1 + 1 tháng = 28/2), số tháng là số lớn nhất mà ngày đầu cộng
        vào vẫn chưa vượt ngày cuối, và cách tách "x năm y tháng z ngày" đi lần lượt từ đơn vị lớn tới nhỏ.
      </p>
      <div className='toolbar'>
        <label>
          Từ <input type='date' value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          Đến <input type='date' value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={withWeeks} onChange={(e) => setWithWeeks(e.target.checked)} /> tách cả tuần
        </label>
      </div>
      <div className='toolbar'>
        {CASES.map(([label, x, y]) => (
          <button
            key={label}
            className='btn'
            onClick={() => {
              setFrom(x);
              setTo(y);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {a && b ? (
        <>
          <div className='stats'>
            <Stat label='Khoảng cách' value={formatPeriod(between(a, b, units))} />
            <Stat label='Số tháng (đúng)' value={measure(a, b, 'month')} />
            <Stat label='Số tháng (trừ thẳng)' value={<span className={naiveMonths(a, b) !== measure(a, b, 'month') ? 'warn' : ''}>{naiveMonths(a, b)}</span>} />
            <Stat label='Số ngày' value={measure(a, b, 'day')} />
          </div>
          <div className='card' style={{ fontFamily: 'monospace', fontSize: 12 }}>
            {[1, 2, 3, 12].map((n) => (
              <div key={n}>
                {toISO(a)} + {n} tháng = <span className='ok'>{toISO(add(a, { month: n }))}</span>
                <span className='muted'>
                  {'  '}(Date tự tràn: {jsAddMonth(a, n)})
                </span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className='card err'>Ngày không hợp lệ</div>
      )}
    </div>
  );
}
