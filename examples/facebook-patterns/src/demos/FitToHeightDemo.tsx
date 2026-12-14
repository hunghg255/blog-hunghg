import { useState } from 'react';
import { BOTTOM_MARGIN, TOP_MARGIN, fitLists } from '../lib/fitToHeight';
import { Stat } from './shared';

const ITEM = 32;
const HEADER = 150; // hồ sơ + mục cố định phía trên
const FOOTER = 60; // liên kết chân thanh bên
const SHORTCUTS = ['Nhóm Đà Lạt', 'Hội chạy bộ', 'Trang công ty', 'Lớp tiếng Nhật', 'CLB sách', 'Nhóm bạn cấp 3', 'Chợ đồ cũ', 'Ảnh mèo'];
const EXPLORE = ['Sự kiện', 'Kỷ niệm', 'Đã lưu', 'Trang', 'Bạn bè', 'Video', 'Marketplace', 'Trò chơi', 'Quỹ từ thiện'];

export default function FitToHeightDemo() {
  const [vh, setVh] = useState(720);
  const [nA, setNA] = useState(6);
  const [nB, setNB] = useState(9);
  const lists = [SHORTCUTS.slice(0, nA), EXPLORE.slice(0, nB)];
  const listsHeight = (nA + nB) * ITEM;
  const r = fitLists({ viewportHeight: vh, navHeight: HEADER + listsHeight + FOOTER, listsHeight, itemHeight: ITEM, counts: [nA || null, nB || null] });

  return (
    <div className='page'>
      <p className='hint'>
        Thanh bên đứng yên nên phải vừa màn hình. Phần cố định giữ nguyên, phần còn lại chia cho hai danh sách: danh sách đầu lấy một nửa, mỗi danh sách
        1 tới 5 mục. Kéo chiều cao màn hình xuống thấp tới khi không đủ chỗ cho mỗi danh sách một mục: thanh bên chuyển sang tự cuộn.
      </p>
      <div className='toolbar'>
        <label>
          Màn hình cao {vh}px <input type='range' min={360} max={1000} value={vh} onChange={(e) => setVh(+e.target.value)} />
        </label>
        <label>
          Lối tắt <input type='number' min={0} max={8} value={nA} onChange={(e) => setNA(Math.max(0, Math.min(8, +e.target.value)))} style={{ width: 50 }} />
        </label>
        <label>
          Khám phá <input type='number' min={0} max={9} value={nB} onChange={(e) => setNB(Math.max(0, Math.min(9, +e.target.value)))} style={{ width: 50 }} />
        </label>
      </div>
      <div className='stats'>
        <Stat label='Số chỗ' value={r.slots} />
        <Stat label='Hiện' value={`${r.show[0]} + ${r.show[1]}`} />
        <Stat label='Chế độ' value={<span className={r.needsScroll ? 'warn' : 'ok'}>{r.needsScroll ? 'tự cuộn' : 'vừa khít'}</span>} />
      </div>
      <div className='muted'>
        Chỗ trống = {vh} − ({HEADER} + {FOOTER}) − ({TOP_MARGIN} + {BOTTOM_MARGIN}) = {vh - HEADER - FOOTER - TOP_MARGIN - BOTTOM_MARGIN}px, chia {ITEM}px một mục.
      </div>
      <div
        className='card'
        style={{ width: 260, height: Math.round(vh / 2.4), overflow: r.needsScroll ? 'auto' : 'hidden', fontSize: 12, marginTop: 8, padding: 8, outline: '1px dashed var(--border, #444)' }}
      >
        <div className='muted' style={{ height: HEADER / 2.4, borderBottom: '1px solid var(--border, #333)' }}>
          hồ sơ, Bảng tin, Tin nhắn…
        </div>
        {lists.map((items, li) =>
          items.length ? (
            <div key={li} style={{ marginTop: 4 }}>
              <b>{li === 0 ? 'Lối tắt' : 'Khám phá'}</b>
              {items.map((t, i) => {
                const hidden = !r.needsScroll && i >= r.show[li];
                return (
                  <div key={t} style={{ height: ITEM / 2.4, opacity: hidden ? 0.25 : 1, textDecoration: hidden ? 'line-through' : undefined }}>
                    {t}
                  </div>
                );
              })}
              {!r.needsScroll && items.length > r.show[li] && <div style={{ color: '#7dd3fc' }}>Xem thêm ({items.length - r.show[li]})</div>}
            </div>
          ) : null,
        )}
        <div className='muted' style={{ height: FOOTER / 2.4, marginTop: 4 }}>
          Quyền riêng tư · Điều khoản
        </div>
      </div>
    </div>
  );
}
