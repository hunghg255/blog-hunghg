import { useMemo, useState } from 'react';
import {
  addWall,
  formatOffset,
  formatUtc,
  formatWall,
  instantToWall,
  matchWall,
  transitionsFromIntl,
  wallOf,
  wallToInstant,
  wallToInstantLikeOriginal,
  type Disambiguation,
} from '../lib/localToInstant';
import { Stat } from './shared';

const ZONES = ['Europe/Berlin', 'America/New_York', 'Australia/Sydney', 'Asia/Ho_Chi_Minh'];
const MODES: Disambiguation[] = ['compatible', 'earlier', 'later', 'reject'];

export default function WallClockGapDemo() {
  const [zone, setZone] = useState('Europe/Berlin');
  const year = 2026;
  const list = useMemo(() => transitionsFromIntl(zone, wallOf(year, 1, 1) - 86400, wallOf(year + 1, 1, 1)), [zone]);
  const real = list.filter((t) => Number.isFinite(t.start) && Number.isFinite(t.offset));
  const [pick, setPick] = useState(0);
  const [delta, setDelta] = useState(30);

  const tr = real[Math.min(pick, real.length - 1)];
  // giờ đồng hồ ngay trước lần đổi, cộng thêm vài phút trên mặt đồng hồ
  const wallBefore = tr ? instantToWall(tr.start - 1, list) + 1 : wallOf(year, 6, 1, 12);
  const wall = addWall(wallBefore, { minute: delta - 60 });
  const m = matchWall(wall, list);

  let original = '';
  try {
    original = formatUtc(wallToInstantLikeOriginal(wall, list));
  } catch (e) {
    original = (e as Error).message;
  }

  return (
    <div className='page'>
      <p className='hint'>
        Chọn một lần đổi giờ trong năm {year}, rồi kéo giờ đồng hồ quanh nó. Lúc đồng hồ nhảy tới, có những giờ không tồn tại (chỗ hở); lúc đồng hồ lùi lại, có những giờ xuất hiện hai
        lần (chỗ chồng). Bảng dưới so cách bản gốc chọn với bốn kiểu của Temporal.
      </p>
      <div className='toolbar'>
        <select value={zone} onChange={(e) => (setZone(e.target.value), setPick(0))}>
          {ZONES.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
        {real.map((t, i) => (
          <button key={t.start} className={i === pick ? 'btn primary' : 'btn'} onClick={() => setPick(i)}>
            {formatUtc(t.start).slice(0, 10)} ({formatOffset(t.offset)})
          </button>
        ))}
      </div>
      {real.length === 0 ? (
        <p className='muted'>Múi giờ này không đổi giờ trong năm {year}: mọi giờ đồng hồ đều có đúng một thời điểm.</p>
      ) : (
        <>
          <div className='toolbar'>
            <label style={{ flex: 1 }}>
              Phút so với lúc đổi giờ: {delta - 60}
              <input type='range' min={0} max={180} value={delta} onChange={(e) => setDelta(Number(e.target.value))} style={{ width: '100%' }} />
            </label>
          </div>
          <div className='stats'>
            <Stat label='Giờ đồng hồ' value={formatWall(wall)} />
            <Stat label='Loại' value={m.kind === 'normal' ? 'bình thường' : m.kind === 'gap' ? 'chỗ hở' : 'chỗ chồng'} />
            <Stat label='Bản gốc chọn (UTC)' value={original} />
          </div>
          <div className='card'>
            <table style={{ width: '100%', fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Kiểu</th>
                  <th style={{ textAlign: 'left' }}>Thời điểm UTC</th>
                  <th style={{ textAlign: 'left' }}>Đổi ngược lại ra giờ đồng hồ</th>
                </tr>
              </thead>
              <tbody>
                {MODES.map((mode) => {
                  let utc: number | null = null;
                  let err = '';
                  try {
                    utc = wallToInstant(wall, list, mode);
                  } catch (e) {
                    err = (e as Error).message;
                  }
                  return (
                    <tr key={mode}>
                      <td>{mode}</td>
                      <td>{utc == null ? <span className='err'>{err}</span> : formatUtc(utc)}</td>
                      <td>
                        {utc == null ? '' : formatWall(instantToWall(utc, list))}
                        {utc != null && instantToWall(utc, list) !== wall && <span className='warn'> (khác giờ đã nhập)</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className='muted'>
            Lần đổi đang chọn: từ {formatUtc(tr.start)}, offset {formatOffset(tr.offset)}. Ở chỗ hở, bản gốc trả đúng thời điểm đổi giờ, nên đổi ngược lại ra giờ đồng hồ là giờ đầu tiên
            có thật sau chỗ hở; Temporal 'compatible' đẩy tới thêm đúng độ dài chỗ hở.
          </p>
        </>
      )}
    </div>
  );
}
