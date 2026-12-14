import { useEffect, useRef, useState } from 'react';
import * as L from '../lib/commentPages';
import { Log, Stat, useLog } from './shared';

const PAGE = 3;
const NAMES = ['Lan', 'Minh', 'Hoa', 'Tuấn', 'Vy', 'Khoa'];

function seed() {
  return Array.from({ length: 14 }, (_, i) => ({ id: `c${i + 1}`, text: `${NAMES[i % NAMES.length]}: bình luận số ${i + 1}` }));
}

export default function CommentPagesDemo() {
  const server = useRef(seed());
  const nextId = useRef(15);
  const [state, setState] = useState(() => L.initialState(PAGE, 'bottom'));
  const stateRef = useRef(state);
  stateRef.current = state;
  const [fetches, setFetches] = useState(0);
  const { lines, add, clear } = useLog(30);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const apply = (s: L.ListState) => {
    stateRef.current = s;
    setState(s);
  };

  useEffect(() => {
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, []);

  function serverPageBefore(firstId: string | undefined) {
    const all = server.current;
    const idx = firstId ? all.findIndex((c) => c.id === firstId) : all.length;
    const start = Math.max(0, idx - PAGE);
    return { ids: all.slice(start, idx).map((c) => c.id), beforeCount: start, afterCount: all.length - idx };
  }

  function fetchBackward(hidden: boolean) {
    setFetches((n) => n + 1);
    const first = stateRef.current.pages[0]?.ids[0];
    add(hidden ? 'tải sẵn một trang, giữ ẩn' : 'gọi server lấy trang trước', 'muted');
    timers.current.push(
      setTimeout(() => {
        const r = serverPageBefore(first);
        if (r.ids.length === 0) return;
        apply(L.receivePage(stateRef.current, { direction: 'backward', ...r, hidden }));
        add(`server trả ${r.ids.join(', ')}${hidden ? ' (ẩn)' : ''}`, 'ok');
      }, 450),
    );
  }

  function start() {
    clear();
    server.current = seed();
    nextId.current = 15;
    setFetches(1);
    const r = serverPageBefore(undefined);
    apply(L.receivePage(L.initialState(PAGE, 'bottom'), { direction: 'forward', ...r }));
    add(`trang đầu: ${r.ids.join(', ')}`, 'ok');
  }

  useEffect(start, []); // eslint-disable-line react-hooks/exhaustive-deps

  function older() {
    const { state: s, fetch } = L.requestPage(stateRef.current, 'backward');
    apply(s);
    if (fetch) fetchBackward(false);
    else add('lật trang ẩn có sẵn thành hiện, không gọi mạng', 'ok');
  }

  function incoming(local: boolean) {
    const id = `c${nextId.current++}`;
    const text = local ? `Tôi: bình luận mới ${id}` : `${NAMES[nextId.current % NAMES.length]}: vừa bình luận ${id}`;
    server.current = [...server.current, { id, text }];
    apply(L.receiveNewComment(stateRef.current, id, { local }));
    add(`${local ? 'tôi viết' : 'có người viết'} ${id}${!stateRef.current.expanded && !local ? ' (đang thu gọn nên ẩn)' : ''}`);
  }

  function remove(id: string) {
    server.current = server.current.filter((c) => c.id !== id);
    apply(L.deleteComment(stateRef.current, id));
    add(`xoá ${id}: cập nhật số đếm của các trang khác`, 'warn');
  }

  function toggle() {
    if (stateRef.current.expanded) {
      apply(L.collapse(stateRef.current));
      add('thu gọn: chỉ đổi cờ, dữ liệu giữ nguyên');
    } else {
      const { state: s, fetch } = L.expand(stateRef.current);
      apply(s);
      add(fetch ? 'mở lại: chưa có trang nào, cần tải' : 'mở lại: lật trang đầu và bình luận mới thành hiện');
    }
  }

  const items = L.renderItems(state);
  const text = (id: string) => server.current.find((c) => c.id === id)?.text ?? id;

  return (
    <div className='page'>
      <p className='hint'>Danh sách giữ các trang đã tải kèm cờ ẩn/hiện. Bấm "Tải sẵn" rồi "Xem bình luận trước": trang ẩn chỉ được lật lên, không gọi server. Bình luận mới đậu vào trang riêng và được tính vào số đếm.</p>
      <div className='toolbar'>
        <button className='btn' onClick={() => fetchBackward(true)}>
          Tải sẵn một trang ẩn
        </button>
        <button className='btn' onClick={() => incoming(false)}>
          Có người bình luận
        </button>
        <button className='btn' onClick={() => incoming(true)}>
          Tôi bình luận
        </button>
        <button className='btn' onClick={toggle}>
          {state.expanded ? 'Thu gọn' : 'Mở lại'}
        </button>
        <button className='btn primary' onClick={start}>
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Lần gọi server' value={fetches} />
        <Stat label='Trang đã tải' value={`${state.pages.length} (${state.pages.filter((p) => p.state === 'HIDDEN').length} ẩn)`} />
        <Stat label='Bình luận mới đang ẩn' value={L.hiddenFreshCount(state)} />
        <Stat label='Tổng theo client' value={L.totalCount(state)} />
      </div>
      <div className='split'>
        <div className='card'>
          {items.map((it, i) =>
            it.type === 'pager' ? (
              <button key={`p${i}`} className='btn' disabled={it.pending} onClick={it.direction === 'backward' ? older : () => apply(L.revealFresh(stateRef.current))} style={{ margin: '4px 0' }}>
                {it.pending ? 'Đang tải…' : it.direction === 'backward' ? `Xem ${it.count} bình luận trước` : `Xem thêm ${it.count} bình luận`}
              </button>
            ) : it.type === 'expander' ? (
              <button key='exp' className='btn' onClick={toggle}>
                Xem {it.count} bình luận
              </button>
            ) : (
              <div key={it.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
                <span className={it.fresh ? 'ok' : undefined} style={{ flex: 1 }}>
                  {text(it.id)}
                </span>
                <button className='btn' onClick={() => remove(it.id)}>
                  Xoá
                </button>
              </div>
            ),
          )}
        </div>
        <div className='sticky'>
          <div className='card muted' style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>
            {state.pages.map((p, i) => (
              <div key={i}>
                trang {i + 1}: [{p.ids.join(', ')}] trước={p.beforeCount} sau={p.afterCount} {p.state === 'HIDDEN' ? 'ẨN' : 'hiện'}
              </div>
            ))}
            <div>mới: [{state.fresh.ids.map((id) => `${id}${state.fresh.visible[id] === 'HIDDEN' ? '*' : ''}`).join(', ')}]</div>
          </div>
          {L.hiddenFreshCount(state) > 0 && state.expanded && (
            <button className='btn' onClick={() => apply(L.revealFresh(stateRef.current))}>
              Hiện {L.hiddenFreshCount(state)} bình luận mới
            </button>
          )}
        </div>
      </div>
      <Log lines={lines} />
    </div>
  );
}
