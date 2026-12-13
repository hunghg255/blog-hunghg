import { useMemo, useRef, useState } from 'react';
import { DAYS_IN_WEEK, formatMinute, gridToRawDayparts, mergePerDay, normalizeDayparts, type Daypart } from '../lib/dayparts';
import { Stat } from './shared';

const DAY = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const empty = () => Array.from({ length: DAYS_IN_WEEK }, () => new Array<boolean>(24).fill(false));

const PRESETS: Record<string, (d: number, h: number) => boolean> = {
  'Giờ hành chính': (d, h) => d < 5 && h >= 8 && h < 17,
  'Trưa và tối': (_d, h) => (h >= 11 && h < 13) || (h >= 19 && h < 22),
  'Gom không tối đa': (d, h) => (d <= 1 && h >= 9 && h < 12) || (d === 1 && h === 7),
};

function fmt(p: Daypart) {
  return `${formatMinute(p.startMinute)}–${formatMinute(p.endMinute)} ${p.days.map((d) => DAY[d]).join(', ')}`;
}

export default function DaypartsDemo() {
  const [grid, setGrid] = useState(() => {
    const g = empty();
    g.forEach((row, d) => row.forEach((_, h) => (row[h] = PRESETS['Gom không tối đa'](d, h))));
    return g;
  });
  const painting = useRef<boolean | null>(null);

  const paint = (d: number, h: number, v: boolean) =>
    setGrid((g) => {
      if (g[d][h] === v) return g;
      const n = g.map((r) => r.slice());
      n[d][h] = v;
      return n;
    });

  const r = useMemo(() => {
    const raw = gridToRawDayparts(grid);
    const perDay = mergePerDay(raw);
    return { raw, perDay, orig: normalizeDayparts(raw), max: normalizeDayparts(raw, 'maximal') };
  }, [grid]);

  return (
    <div className='page' onPointerUp={() => (painting.current = null)} onPointerLeave={() => (painting.current = null)}>
      <p className='hint'>
        Kéo trên lưới để bật, tắt giờ chạy quảng cáo. Mỗi ô là một mục một giờ chưa gộp. Bước 1 gộp các giờ liền nhau trong từng ngày; bước 2 gom các ngày có cùng khoảng. Mẫu "Gom
        không tối đa" cho thấy cách gom của bản gốc chỉ so khoảng đang đứng đầu mỗi ngày, nên 09:00–12:00 xuất hiện hai lần.
      </p>
      <div className='toolbar'>
        {Object.entries(PRESETS).map(([name, f]) => (
          <button key={name} className='btn' onClick={() => setGrid(empty().map((row, d) => row.map((_, h) => f(d, h))))}>
            {name}
          </button>
        ))}
        <button className='btn' onClick={() => setGrid(empty())}>
          Xoá hết
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `32px repeat(24, 1fr)`, gap: 2, userSelect: 'none', touchAction: 'none', maxWidth: 760 }}>
        <div />
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} className='muted' style={{ fontSize: 10, textAlign: 'center' }}>
            {h}
          </div>
        ))}
        {grid.map((row, d) => [
          <div key={`l${d}`} style={{ fontSize: 12 }}>
            {DAY[d]}
          </div>,
          ...row.map((on, h) => (
            <div
              key={`${d}-${h}`}
              onPointerDown={(e) => {
                (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
                painting.current = !on;
                paint(d, h, !on);
              }}
              onPointerEnter={() => painting.current != null && paint(d, h, painting.current)}
              style={{ height: 20, borderRadius: 3, cursor: 'pointer', background: on ? '#1877f2' : 'rgba(128,128,128,.18)' }}
            />
          )),
        ])}
      </div>
      <div className='stats'>
        <Stat label='Mục chưa gộp' value={r.raw.length} />
        <Stat label='Khoảng sau bước 1' value={r.perDay.reduce((n, l) => n + l.length, 0)} />
        <Stat label='Mục, cách bản gốc' value={r.orig.length} />
        <Stat label='Mục, gom tối đa' value={r.max.length} />
      </div>
      <div className='split'>
        <div className='card'>
          <b>Cách bản gốc</b>
          {r.orig.map((p, i) => (
            <div key={i}>{fmt(p)}</div>
          ))}
        </div>
        <div className='card'>
          <b>Gom tối đa</b>
          {r.max.map((p, i) => (
            <div key={i}>{fmt(p)}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
