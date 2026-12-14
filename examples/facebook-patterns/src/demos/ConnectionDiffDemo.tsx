import { useRef, useState } from 'react';
import { initialSnapshot, nextSnapshot, type CommentNode, type Snapshot } from '../lib/connectionDiff';
import { Log, Stat, useLog } from './shared';

const seed = (): CommentNode[] => [
  { id: '101', body: 'Ảnh đẹp quá' },
  { id: '102', body: 'Đi đâu vậy?' },
  { id: '103', body: 'Cho mình xin địa chỉ' },
];

/** "Server" giữ danh sách; mỗi thao tác tạo một ảnh chụp connection mới và đưa qua nextSnapshot. */
export default function ConnectionDiffDemo() {
  const { lines, add, clear } = useLog(40);
  const list = useRef<CommentNode[]>(seed());
  const nextClient = useRef(1);
  const nextServer = useRef(200);
  const [snap, setSnap] = useState<Snapshot>(() => initialSnapshot(list.current.map((n) => ({ node: n }))));

  function publish(label: string, opts: { isRefetching?: boolean; withNull?: boolean } = {}) {
    const edges: { node: CommentNode | null }[] = list.current.map((n) => ({ node: { ...n } }));
    if (opts.withNull) edges.splice(1, 0, { node: null }, { node: { ...list.current[0] } });
    const warns: string[] = [];
    const s = nextSnapshot(snap, edges, { isRefetching: opts.isRefetching, warn: (w) => warns.push(w) });
    setSnap(s);
    add(label);
    if (warns.length) add(`cảnh báo: ${warns.join(', ')}`, 'warn');
    const ev: string[] = [];
    if (s.newlyCreatedIds.length) ev.push(`mới tạo [${s.newlyCreatedIds.join(', ')}]`);
    if (s.removedIds.length) ev.push(`bị xoá [${s.removedIds.join(', ')}]`);
    if (s.updatedToServer.length) ev.push(`tạm → thật ${s.updatedToServer.map((u) => `${u.clientId}→${u.serverId}`).join(', ')}`);
    if (s.newlyHiddenIds.length) ev.push(`vừa ẩn [${s.newlyHiddenIds.join(', ')}]`);
    if (s.newlyUnhiddenIds.length) ev.push(`hiện lại [${s.newlyUnhiddenIds.join(', ')}]`);
    add(ev.length ? `suy ra: ${ev.join('; ')}` : 'suy ra: không có sự kiện nào', ev.length ? 'ok' : 'muted');
  }

  function compose() {
    const id = `client:${nextClient.current++}`;
    list.current = [...list.current, { id, body: 'Bình luận tôi vừa viết', is_locally_composed: true }];
    publish(`viết bình luận, connection có ${id} (lạc quan)`);
  }

  function serverAck() {
    const pending = list.current.find((n) => n.id.startsWith('client:'));
    if (!pending) return add('không có bình luận tạm nào', 'warn');
    const serverId = String(nextServer.current++);
    list.current = list.current.map((n) => (n === pending ? { ...n, id: serverId, client_id: pending.id } : n));
    publish(`server trả id ${serverId} cho ${pending.id}`);
  }

  function realtime() {
    const id = String(nextServer.current++);
    list.current = [...list.current, { id, body: 'Bình luận của người khác', is_created_from_subscription: true }];
    publish(`bình luận ${id} tới qua kênh realtime`);
  }

  function plainGrow() {
    const id = String(nextServer.current++);
    list.current = [{ id, body: 'Bình luận cũ hơn' }, ...list.current];
    publish(`tải thêm trang cũ, có ${id}`);
  }

  function remove() {
    if (list.current.length === 0) return;
    const victim = list.current[list.current.length - 1];
    list.current = list.current.slice(0, -1);
    publish(`xoá ${victim.id}`);
  }

  function toggleHide() {
    const t = list.current[0];
    if (!t) return;
    const hidden = t.spam_display_mode && t.spam_display_mode !== 'none';
    list.current = [{ ...t, spam_display_mode: hidden ? 'none' : 'collapsed' }, ...list.current.slice(1)];
    publish(`${hidden ? 'bỏ ẩn' : 'ẩn'} ${t.id}`);
  }

  function refetch() {
    list.current = list.current.slice(-2);
    publish('tải lại cả connection với cửa sổ nhỏ hơn (isRefetching)', { isRefetching: true });
  }

  return (
    <div className='page'>
      <p className='hint'>Mỗi nút đổi danh sách phía server rồi gửi một ảnh chụp connection mới. Component không được báo "chuyện gì vừa xảy ra"; nó chỉ có ảnh trước và ảnh sau, và tự suy ra sự kiện.</p>
      <div className='toolbar'>
        <button className='btn primary' onClick={compose}>Tôi bình luận</button>
        <button className='btn' onClick={serverAck}>Server trả id thật</button>
        <button className='btn' onClick={realtime}>Bình luận realtime</button>
        <button className='btn' onClick={plainGrow}>Tải trang cũ</button>
        <button className='btn' onClick={remove}>Xoá bình luận cuối</button>
        <button className='btn' onClick={toggleHide}>Ẩn/hiện bình luận đầu</button>
        <button className='btn' onClick={refetch}>Tải lại cả danh sách</button>
        <button className='btn' onClick={() => publish('ảnh chụp có cạnh null và id trùng', { withNull: true })}>Gửi dữ liệu bẩn</button>
      </div>
      <div className='stats'>
        <Stat label='Bình luận' value={snap.ids.length} />
        <Stat label='Id tạm' value={snap.clientIds.length} />
        <Stat label='Đang ẩn' value={snap.hiddenIds.length} />
      </div>
      <div className='card muted' style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>
        {snap.ids.map((id) => (
          <div key={id}>
            {id} {snap.byId[id]?.client_id ? `(client_id ${snap.byId[id].client_id})` : ''} {snap.hiddenIds.includes(id) ? 'ẨN' : ''}: {snap.byId[id]?.body}
          </div>
        ))}
      </div>
      <button className='btn' onClick={clear}>Xoá nhật ký</button>
      <Log lines={lines} />
    </div>
  );
}
