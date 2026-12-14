import { useMemo, useState } from 'react';
import { Status, buildActive, buildRanking, getRank, mergeSearchGrouped, mergeSearchInterleaved, parseBuddyEntry, sidebarList } from '../lib/rankedBuddies';
import { Stat } from './shared';

const NAMES: Record<string, string> = { '11': 'An', '12': 'Bình', '13': 'Chi', '14': 'Dũng', '15': 'Giang', '16': 'Hà', '17': 'Khoa', '18': 'Linh' };
/** danh sách máy chủ xếp hạng sẵn lúc tải trang, kèm trạng thái lúc xếp hạng */
const PRELOAD = ['11-2', '12-2', '13-1', '14-2', '15-0', '16-2', '17-3', '18-1'];
const STATUS_NAME: Record<number, string> = { 0: 'offline', 1: 'idle', 2: 'active', 3: 'mobile' };
const THREADS = [
  { id: 't1', name: 'Nhóm đi Đà Lạt' },
  { id: 't2', name: 'Nhóm lớp 12A' },
];
const PAGES = [{ id: 'p1', name: 'Page Quán Cơm Bình' }];

export default function RankedBuddiesDemo() {
  const entries = useMemo(() => PRELOAD.map(parseBuddyEntry), []);
  const [cur, setCur] = useState<Record<string, number>>(() => Object.fromEntries(entries.map((e) => [e.id, e.status])));
  const [blocked, setBlocked] = useState<Record<string, boolean>>({});
  const [grouped, setGrouped] = useState(false);
  const [limit, setLimit] = useState(4);

  const status = (id: string) => cur[id];
  const ranking = buildRanking(entries, status);
  const active = buildActive(entries);
  const side = sidebarList(entries, limit, status, (id) => !!blocked[id]);
  const src = { friends: entries.map((e) => ({ id: e.id, name: NAMES[e.id] })), threads: THREADS, pages: PAGES };
  const search = (grouped ? mergeSearchGrouped : mergeSearchInterleaved)(src, ranking);

  return (
    <div className='page'>
      <p className='hint'>
        Máy chủ gửi sẵn danh sách bạn đã xếp hạng, mỗi mục kèm trạng thái lúc xếp hạng. Đổi trạng thái hiện tại của một người: người đó rơi khỏi bảng xếp hạng (thứ hạng cũ không còn
        đáng tin) và xuống cuối với hạng bằng độ dài danh sách. Danh sách "đang hoạt động" thì vẫn theo trạng thái cũ. Ô tìm kiếm sắp chung bạn, nhóm chat và Page theo một con số,
        nên các loại xen kẽ.
      </p>
      <table>
        <thead>
          <tr>
            <th>Bạn</th>
            <th>Lúc xếp hạng</th>
            <th>Hiện tại</th>
            <th>Hạng</th>
            <th>Chặn thấy mình</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id} className={cur[e.id] === e.status ? '' : 'muted'}>
              <td>{NAMES[e.id]}</td>
              <td>{STATUS_NAME[e.status]}</td>
              <td>
                <select value={cur[e.id]} onChange={(ev) => setCur((c) => ({ ...c, [e.id]: +ev.target.value }))}>
                  {Object.values(Status).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_NAME[s]}
                    </option>
                  ))}
                </select>
              </td>
              <td>{getRank(ranking, e.id)}</td>
              <td>
                <input type='checkbox' checked={!!blocked[e.id]} onChange={(ev) => setBlocked((b) => ({ ...b, [e.id]: ev.target.checked }))} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className='toolbar'>
        <label>
          Chỗ trên thanh bên {limit} <input type='range' min={1} max={8} value={limit} onChange={(e) => setLimit(+e.target.value)} />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={grouped} onChange={(e) => setGrouped(e.target.checked)} /> Ô tìm kiếm sắp theo nhóm
        </label>
      </div>
      <div className='stats'>
        <Stat label='Bảng xếp hạng' value={ranking.order.map((id) => NAMES[id]).join(', ') || '—'} />
        <Stat label='Thanh bên' value={side.map((id) => NAMES[id]).join(', ') || '—'} />
        <Stat label='Đang hoạt động (theo lúc xếp hạng)' value={active.order.map((id) => NAMES[id]).join(', ')} />
      </div>
      <div className='card'>
        <b>Ô tìm kiếm</b>
        {search.map((s) => (
          <div key={s.id}>
            {s.title} <small className='muted'>{s.kind === 'friend' ? 'bạn' : s.kind === 'thread' ? 'nhóm chat' : 'Page'}, order {s.order}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
