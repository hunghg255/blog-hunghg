import { useState } from 'react';
import {
  appointmentLabel,
  formatInZone,
  nextSameTime,
  nextSlot,
  wallParts,
  wallToInstant,
  type WallParts,
} from '../lib/shopTimeLabel';
import { Stat } from './shared';

const VIEWERS = [
  { zone: 'Asia/Ho_Chi_Minh', label: 'Bạn ở TP.HCM', city: 'TP.HCM' },
  { zone: 'America/Chicago', label: 'Bạn ở Chicago', city: 'Chicago' },
];
// Giả sử bây giờ là 22:30 ngày 14/12/2026 ở TP.HCM.
const NOW = Date.UTC(2026, 11, 14, 15, 30);

const SHOPS = [
  { zone: 'America/Chicago', label: 'Tiệm ở Chicago' },
  { zone: 'Asia/Shanghai', label: 'Tiệm ở Thượng Hải' },
  { zone: 'Asia/Jakarta', label: 'Tiệm ở Jakarta' },
  { zone: 'Asia/Ho_Chi_Minh', label: 'Tiệm ở TP.HCM' },
];

const SLOTS = [
  { days: 0, hour: 23, minute: 30, label: 'Tối nay' },
  { days: 1, hour: 9, minute: 0, label: 'Sáng mai' },
  { days: 3, hour: 14, minute: 30, label: 'Ba ngày nữa' },
];

function shopSlot(zone: string, days: number, hour: number, minute: number) {
  const today = wallParts(NOW, zone);
  const d = new Date(Date.UTC(today.year, today.month - 1, today.day + days));
  const w: WallParts = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour, minute };
  return wallToInstant(w, zone);
}

const QUARTERS = [0, 7, 14, 15].map((m) => ({ m, ms: Date.UTC(2026, 11, 14, 3, m, 20) }));

// Lịch cũ ở New York: 10:00 ngày 7/3/2026, mở lại vào sáng 9/3 (sau ngày đổi giờ 8/3).
const NY = 'America/New_York';
const NY_OLD = wallToInstant({ year: 2026, month: 3, day: 7, hour: 10, minute: 0 }, NY);
const NY_NOW = Date.UTC(2026, 2, 9, 12, 0);

export default function ShopTimeLabelDemo() {
  const [shop, setShop] = useState(SHOPS[0].zone);
  const [legacy, setLegacy] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const viewer = VIEWERS[viewerIndex];
  const viewerZone = viewer.zone;

  const rows = SLOTS.map((s) => {
    const ms = shopSlot(shop, s.days, s.hour, s.minute);
    const a = appointmentLabel(ms, { shopZone: shop, viewerZone, now: NOW, legacy: true });
    const b = appointmentLabel(ms, { shopZone: shop, viewerZone, now: NOW });
    return { ...s, ms, a, b };
  });
  const differs = rows.filter((r) => r.a.text !== r.b.text).length;
  const shown = (r: (typeof rows)[number]) => (legacy ? r.a : r.b);

  return (
    <div className='page'>
      <p className='hint'>
        Bây giờ là 22:30 ngày 14/12 ở TP.HCM (9:30 sáng ở Chicago). Chọn nơi bạn đang ở và tiệm ở múi giờ khác để xem
        nhãn giờ hẹn. Trong ngoặc vuông là giờ thật ở tiệm và ở chỗ bạn.
      </p>
      <div className='toolbar'>
        {VIEWERS.map((v, i) => (
          <button key={v.zone} className={'btn' + (viewerIndex === i ? ' active' : '')} onClick={() => setViewerIndex(i)}>
            {v.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {SHOPS.map((s) => (
          <button key={s.zone} className={'btn' + (shop === s.zone ? ' active' : '')} onClick={() => setShop(s.zone)}>
            {s.label}
          </button>
        ))}
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy((v) => !v)}>
          {legacy ? 'Đang dùng bản gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='log'>
        {rows.map((r) => (
          <div key={r.label} className={r.a.text === r.b.text ? undefined : legacy ? 'warn' : 'ok'}>
            {r.label} [{formatInZone(r.ms, shop)} tại tiệm, {formatInZone(r.ms, viewerZone)} ở {viewer.city}] → {shown(r).text}
          </div>
        ))}
      </div>
      <p className='hint'>Mốc đặt lịch 15 phút kế tiếp (giờ UTC) khi bây giờ là:</p>
      <div className='log'>
        {QUARTERS.map((q) => {
          const a = formatInZone(nextSlot(q.ms, { legacy: true }), 'UTC').slice(6);
          const b = formatInZone(nextSlot(q.ms), 'UTC').slice(6);
          return (
            <div key={q.m} className={legacy ? 'warn' : undefined}>
              {formatInZone(q.ms, 'UTC').slice(6)} → {legacy ? a : b}
            </div>
          );
        })}
      </div>
      <p className='hint'>
        Lịch cũ ở New York lúc 10:00 ngày 7/3, mở lại sáng 9/3 (sau ngày đổi giờ):{' '}
        {formatInZone(nextSameTime(NY_OLD, NY_NOW, NY, { legacy }), NY)}
      </p>
      <div className='stats'>
        <Stat label='Nhãn gốc khác bản mới' value={differs} />
        <Stat label='Ghi chú múi (đang xem)' value={rows.map((r) => shown(r).zone || '–').join(' · ')} />
      </div>
    </div>
  );
}
