import { useEffect, useState } from 'react';
import { TimeOfDay, inTimeRange } from '../lib/timeOfDay';
import { Stat } from './shared';

const ZONES = ['Asia/Ho_Chi_Minh', 'Europe/London', 'America/New_York', 'Asia/Kolkata'];

export default function TimeOfDayDemo() {
  const [h, setH] = useState(23);
  const [m, setM] = useState(30);
  const [delta, setDelta] = useState(60);
  const [rs, setRs] = useState(22);
  const [re, setRe] = useState(2);
  const [secs, setSecs] = useState(90000);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const t = TimeOfDay.of(h, m);
  const added = t.add({ minute: delta });
  const viaDate = t.addViaDate({ minute: delta });
  const start = TimeOfDay.of(rs);
  const end = TimeOfDay.of(re);
  const naive = t.toSecondOfDay() >= start.toSecondOfDay() && t.toSecondOfDay() < end.toSecondOfDay();

  return (
    <div className='page'>
      <p className='hint'>
        Giờ trong ngày không có ngày đi kèm. Cộng trừ vòng qua nửa đêm: 23:30 + 60 phút = 00:30. Bản gốc làm bằng cách đặt giờ lên 1/1/2016 theo UTC rồi để Date tự tràn; bản viết
        lại dùng modulo trên số giây, hai cột phải luôn bằng nhau. Khoảng 22:00–02:00 vắt qua nửa đêm: so "lớn hơn đầu và nhỏ hơn cuối" thì sai.
      </p>
      <div className='toolbar'>
        <label>
          Giờ {h} <input type='range' min={0} max={23} value={h} onChange={(e) => setH(+e.target.value)} />
        </label>
        <label>
          phút {m} <input type='range' min={0} max={59} value={m} onChange={(e) => setM(+e.target.value)} />
        </label>
        <label>
          cộng {delta} phút <input type='range' min={-1500} max={1500} step={5} value={delta} onChange={(e) => setDelta(+e.target.value)} />
        </label>
      </div>
      <div className='stats'>
        <Stat label='Giờ gốc' value={t.toString()} />
        <Stat label='Cộng (modulo)' value={added.toString()} />
        <Stat label='Cộng (qua Date, như bản gốc)' value={viaDate.toString()} />
        <Stat label='floor theo giờ' value={t.floor('hour').toString()} />
        <Stat label='ceil theo giờ' value={t.ceil('hour').toString()} />
      </div>
      <div className='toolbar'>
        <label>
          Khoảng từ {rs}:00 <input type='range' min={0} max={23} value={rs} onChange={(e) => setRs(+e.target.value)} />
        </label>
        <label>
          tới {re}:00 <input type='range' min={0} max={23} value={re} onChange={(e) => setRe(+e.target.value)} />
        </label>
      </div>
      <div className='stats'>
        <Stat label={`${t} trong khoảng (vòng tròn)`} value={String(inTimeRange(t, start, end))} />
        <Stat label='So thẳng đầu ≤ t < cuối' value={String(naive)} />
      </div>
      <p className={inTimeRange(t, start, end) !== naive ? 'warn' : 'muted'}>
        {inTimeRange(t, start, end) !== naive ? 'Hai cách cho kết quả khác nhau: khoảng vắt qua nửa đêm.' : 'Hai cách cho cùng kết quả.'}
      </p>
      <div className='toolbar'>
        <label>
          Số giây từ 0 giờ <input type='number' value={secs} onChange={(e) => setSecs(+e.target.value)} style={{ width: 110 }} />
        </label>
      </div>
      <div className='stats'>
        <Stat label='fromSecondOfDay như bản gốc' value={TimeOfDay.fromSecondOfDayLikeOriginal(secs).toString()} />
        <Stat label='fromSecondOfDay đưa về trong ngày' value={TimeOfDay.fromSecondOfDay(secs).toString()} />
      </div>
      <div className='stats'>
        {ZONES.map((z) => (
          <Stat key={z} label={`Bây giờ ở ${z}`} value={TimeOfDay.fromInstant(now, z).toString()} />
        ))}
      </div>
    </div>
  );
}
