import { useMemo, useRef, useState } from 'react';
import { BUFFER_SIZE, FakeAlbum, PhotoCursor, type CursorAction } from '../lib/photoCursor';
import { Log, Stat, useLog } from './shared';

const TOTAL = 30;
const FETCH_MS = 900;
const PRELOAD_MS = 300;

export default function PhotoCursorDemo() {
  const [reverse, setReverse] = useState(false);
  const [dedupe, setDedupe] = useState(true);
  const [, force] = useState(0);
  const { lines, add } = useLog();
  const fetches = useRef(0);
  const pending = useRef<{ forward: boolean; backward: boolean }>({ forward: false, backward: false });
  const state = useRef<{ album: FakeAlbum; cursor: PhotoCursor } | null>(null);

  const init = (rev: boolean) => {
    const album = new FakeAlbum(TOTAL, { offset: 10, length: 6 });
    const cursor = new PhotoCursor(album, { position: 12, reverse: rev });
    state.current = { album, cursor };
    fetches.current = 0;
    pending.current = { forward: false, backward: false };
    run(cursor.open(), 'mở');
  };

  const run = (acts: CursorAction[] | null, what: string) => {
    const s = state.current!;
    if (!acts) {
      add(`${what}: không được lật (đã ở mép, chưa tải thêm)`, 'warn');
      return;
    }
    for (const a of acts) {
      if (a.type === 'loading') add(`${what}: ảnh #${a.index} chưa có, hiện vòng chờ`, 'warn');
      if (a.type === 'preload') {
        add(`${what}: tải trước ${a.ids.join(', ')}`, 'muted');
        setTimeout(() => {
          a.ids.forEach((id) => s.cursor.markPreloaded(id));
          force((n) => n + 1);
        }, PRELOAD_MS);
      }
      if (a.type === 'fetch') {
        if (dedupe && pending.current[a.direction]) {
          add(`${what}: bỏ qua lần xin thêm ${a.direction === 'forward' ? 'phía sau' : 'phía trước'} vì đang có một yêu cầu`, 'muted');
          continue;
        }
        pending.current[a.direction] = true;
        fetches.current++;
        add(`${what}: xin máy chủ ${a.count} ảnh ${a.direction === 'forward' ? `sau #${a.fromIndex}` : `trước #${a.fromIndex}`}`);
        setTimeout(() => {
          const n = s.album.fetch(a.direction, a.count);
          pending.current[a.direction] = false;
          add(`máy chủ trả ${n} ảnh, cửa sổ giờ là #${s.album.win.offset}–#${s.album.win.offset + s.album.win.length - 1}`, 'ok');
          force((k) => k + 1);
        }, FETCH_MS);
      }
    }
    force((n) => n + 1);
  };

  useMemo(() => init(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  const s = state.current!;
  const w = s.album.win;

  return (
    <div className='page'>
      <p className='hint'>
        Album {TOTAL} ảnh, client mới có cửa sổ #{10}–#{15}. Mỗi lần lật, ảnh mới được tải trước, rồi nhìn tiếp {BUFFER_SIZE} ảnh theo hướng vừa lật: vượt cửa sổ thì xin máy chủ
        thêm, còn trong cửa sổ thì tải trước. Chỉ được lố một ô ra ngoài cửa sổ. Bấm "Sau" thật nhanh: tắt "gộp yêu cầu đang chờ" để thấy cùng một trang bị xin nhiều lần.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => run(s.cursor.backward(), 'Trước')}>
          ◀ Trước
        </button>
        <button className='btn primary' onClick={() => run(s.cursor.forward(), 'Sau')}>
          Sau ▶
        </button>
        <label className='switch'>
          <input
            type='checkbox'
            checked={reverse}
            onChange={(e) => {
              setReverse(e.target.checked);
              init(e.target.checked);
            }}
          />{' '}
          Album đảo chiều
        </label>
        <label className='switch'>
          <input type='checkbox' checked={dedupe} onChange={(e) => setDedupe(e.target.checked)} /> Gộp yêu cầu đang chờ
        </label>
        <button className='btn' onClick={() => init(reverse)}>
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Vị trí' value={`#${s.cursor.position}`} />
        <Stat label='Cửa sổ' value={`#${w.offset}–#${w.offset + w.length - 1}`} />
        <Stat label='Album đã vòng' value={String(s.album.looped())} />
        <Stat label='Lần xin máy chủ' value={fetches.current} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${TOTAL}, 1fr)`, gap: 2 }}>
        {Array.from({ length: TOTAL }, (_, i) => {
          const id = s.album.at(i);
          const cur = i === s.cursor.position;
          const bg = !id ? 'rgba(128,128,128,.15)' : s.cursor.isPreloaded(id) ? '#34a853' : '#9ab7e6';
          return (
            <div key={i} title={`#${i}`} style={{ height: 34, background: bg, borderRadius: 3, outline: cur ? '2px solid currentColor' : undefined, fontSize: 9, textAlign: 'center', lineHeight: '34px' }}>
              {i}
            </div>
          );
        })}
      </div>
      <p className='muted'>Xám: chưa có. Xanh nhạt: đã có trong cửa sổ. Xanh lá: đã tải trước. Viền: ảnh đang xem.</p>
      <Log lines={lines} />
    </div>
  );
}
