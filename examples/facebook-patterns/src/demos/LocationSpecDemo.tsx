import { useState } from 'react';
import { diffLocationSpecs, distanceMeters, type LocationSpec } from '../lib/locationSpecEqual';
import { Stat } from './shared';

const PIN = { latitude: 10.7766, longitude: 106.7009, radius: 1, distance_unit: 'kilometer' as const, name: 'Cửa hàng Q1' };

const SAVED: LocationSpec = {
  countries: ['VN', 'TH'],
  cities: [{ key: 'hcm', name: 'TP.HCM', radius: 10, distance_unit: 'mile' }],
  custom_locations: [PIN],
};

const EDITS: { label: string; apply: (s: LocationSpec) => LocationSpec; note: string }[] = [
  { label: 'Đảo thứ tự quốc gia', apply: (s) => ({ ...s, countries: ['TH', 'VN'] }), note: 'không đổi gì' },
  {
    label: 'Thêm ghim thứ hai cách 55 m',
    apply: (s) => ({
      ...s,
      custom_locations: [...(s.custom_locations ?? []), { ...PIN, latitude: 10.777, longitude: 106.7012, name: 'Kho' }],
    }),
    note: 'có đổi',
  },
  {
    label: 'Dời ghim lên 78 m',
    apply: (s) => ({ ...s, custom_locations: [{ ...PIN, latitude: 10.7773 }] }),
    note: 'có đổi',
  },
  {
    label: 'Bỏ chữ "mile" ở bán kính thành phố',
    apply: (s) => ({ ...s, cities: [{ key: 'hcm', name: 'TP.HCM', radius: 10 }] }),
    note: 'không đổi gì (mặc định là dặm)',
  },
  {
    label: 'Chọn "đang du lịch tới"',
    apply: (s) => ({ ...s, location_types: ['travel_in'] }),
    note: 'có đổi',
  },
];

export default function LocationSpecDemo() {
  const [draft, setDraft] = useState<LocationSpec>(SAVED);
  const [last, setLast] = useState<(typeof EDITS)[number] | null>(null);
  const [legacy, setLegacy] = useState(false);

  const legacyDiff = diffLocationSpecs(SAVED, draft, { legacy: true });
  const fixedDiff = diffLocationSpecs(SAVED, draft, { defaultUnit: 'mile' });
  const diff = legacy ? legacyDiff : fixedDiff;
  const pins = draft.custom_locations ?? [];

  return (
    <div className='page'>
      <p className='hint'>
        Màn hình sửa vùng nhắm của một quảng cáo. Nút Lưu chỉ bật khi bản nháp khác bản đã lưu. Mỗi nút làm một thay đổi
        trên bản đã lưu.
      </p>
      <div className='toolbar'>
        {EDITS.map((e) => (
          <button
            key={e.label}
            className={'btn' + (last === e ? ' active' : '')}
            onClick={() => {
              setDraft(e.apply(SAVED));
              setLast(e);
            }}
          >
            {e.label}
          </button>
        ))}
        <button
          className='btn'
          onClick={() => {
            setDraft(SAVED);
            setLast(null);
          }}
        >
          Đặt lại
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy((v) => !v)}>
          {legacy ? 'Đang dùng bản gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='log'>
        <div className='muted'>Quốc gia: {(draft.countries ?? []).join(', ')}</div>
        <div className='muted'>
          Thành phố: {(draft.cities ?? []).map((c) => `${c.name} ${c.radius} ${c.distance_unit ?? '(không ghi đơn vị)'}`)}
        </div>
        {pins.map((p, i) => (
          <div key={i} className='muted'>
            Ghim {p.name}: {p.latitude.toFixed(4)}, {p.longitude.toFixed(4)}
            {i > 0 || p !== PIN ? ` (cách ghim đã lưu ${distanceMeters(PIN, p).toFixed(0)} m)` : ''}
          </div>
        ))}
        <div className='muted'>Loại vị trí: {(draft.location_types ?? []).join(', ') || '(để trống)'}</div>
        {last && (
          <div className={(legacyDiff.length > 0) === (fixedDiff.length > 0) ? 'ok' : 'warn'}>
            Thật ra: {last.note}. Gốc thấy {legacyDiff.length ? legacyDiff.join(', ') : 'không đổi'}; mới thấy{' '}
            {fixedDiff.length ? fixedDiff.join(', ') : 'không đổi'}.
          </div>
        )}
      </div>
      <div className='stats'>
        <Stat label='Nút Lưu' value={diff.length ? 'bật' : 'tắt'} />
        <Stat label='Trường khác' value={diff.join(', ') || '–'} />
      </div>
    </div>
  );
}
