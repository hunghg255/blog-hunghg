import { useState } from 'react';
import { formatServiceDuration, legacyFormatDuration, type DurationUnit } from '../lib/durationFormat';
import { Stat } from './shared';

const SAMPLES: { label: string; seconds: number }[] = [
  { label: 'Cắt tóc 45 phút', seconds: 45 * 60 },
  { label: 'Massage 1 giờ 30 phút', seconds: 5400 },
  { label: 'Gói 59 phút 40 giây', seconds: 59 * 60 + 40 },
  { label: 'Khoá học 31 ngày', seconds: 31 * 86400 },
  { label: 'Gói 365 ngày', seconds: 365 * 86400 },
  { label: 'Gói 365,2 ngày', seconds: Math.round(365.2 * 86400) },
  { label: 'Chưa nhập (0 giây)', seconds: 0 },
];

const show = (s: string) => s.replace(/ /g, '·');

export default function DurationFormatDemo() {
  const [largest, setLargest] = useState<DurationUnit>('day');
  const [smallest, setSmallest] = useState<DurationUnit>('minute');
  const [varies, setVaries] = useState(false);
  const [enabled, setEnabled] = useState(true);

  const rows = SAMPLES.map((s) => {
    const legacy = enabled ? legacyFormatDuration(s.seconds, varies) : 'Khoảng thời gian không cố định';
    const fixed = formatServiceDuration({ duration: s.seconds, varies, enabled }, { largest, smallest });
    return { ...s, legacy, fixed };
  });
  const badLegacy = rows.filter((r) => /^ | $| {2}/.test(r.legacy) || r.legacy.trim() === '').length;

  return (
    <div className='page'>
      <p className='hint'>
        Thời lượng dịch vụ trên trang đặt lịch. Cột trái là bản gốc (dấu cách hiện thành ·), cột phải là bản viết lại.
        Đổi đơn vị lớn nhất và nhỏ nhất để xem cách làm tròn.
      </p>
      <div className='toolbar'>
        {(['week', 'day', 'hour'] as DurationUnit[]).map((u) => (
          <button key={u} className={'btn' + (largest === u ? ' active' : '')} onClick={() => setLargest(u)}>
            Lớn nhất: {u === 'week' ? 'tuần' : u === 'day' ? 'ngày' : 'giờ'}
          </button>
        ))}
        {(['minute', 'second'] as DurationUnit[]).map((u) => (
          <button key={u} className={'btn' + (smallest === u ? ' active' : '')} onClick={() => setSmallest(u)}>
            Nhỏ nhất: {u === 'minute' ? 'phút' : 'giây'}
          </button>
        ))}
        <button className={'btn' + (varies ? ' active' : '')} onClick={() => setVaries(!varies)}>
          Thời lượng thay đổi (trở lên)
        </button>
        <button className={'btn' + (!enabled ? ' active' : '')} onClick={() => setEnabled(!enabled)}>
          Tắt thời lượng
        </button>
      </div>
      <div className='log'>
        {rows.map((r) => (
          <div key={r.label}>
            <b>{r.label}</b>
            <div className='muted'>gốc: “{show(r.legacy)}”</div>
            <div className='ok'>mới: “{r.fixed}”</div>
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Dòng gốc thừa dấu cách hoặc rỗng' value={badLegacy} />
      </div>
    </div>
  );
}
