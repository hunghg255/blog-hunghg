import { useMemo, useRef, useState } from 'react';
import { isValidId, normalizeIncoming, pairKey, parseId, ThreadIdMap } from '../lib/threadIdMap';
import { Log, Stat, useLog } from './shared';

interface Thread {
  clientId: string;
  title: string;
}

export default function ThreadIdMapDemo() {
  const { lines, add, clear } = useLog(40);
  const [, force] = useState(0);
  const map = useMemo(() => new ThreadIdMap({ fetchThread: (id) => add(`hỏi server thông tin của ${id}`, 'muted') }), [add]);
  const [threads, setThreads] = useState<Thread[]>([{ clientId: 'user:100004', title: 'Lan (hai người)' }]);
  const nextRoot = useRef(1);
  const nextFbid = useRef(77001);
  const [a, setA] = useState('user:99');
  const [viewer, setViewer] = useState('100');

  function createGroup() {
    const clientId = `root:tmp${nextRoot.current++}`;
    setThreads((t) => [...t, { clientId, title: `Nhóm mới ${clientId.slice(5)}` }]);
    add(`tạo nhóm ở client với id tạm ${clientId}, chưa có id server`);
  }

  function copyLink(t: Thread) {
    if (map.canLinkExternally(t.clientId)) {
      const sid = parseId(t.clientId).type === 'user' ? parseId(t.clientId).value : map.serverIdNow(t.clientId);
      add(`${t.title}: liên kết /t/${sid}`, 'ok');
      return;
    }
    add(`${t.title}: chưa dựng được liên kết, xếp hàng chờ id server`, 'warn');
    map.whenServerId(t.clientId, (sid) => add(`${t.title}: có id server ${sid}, liên kết /t/${sid}`, 'ok'));
    force((n) => n + 1);
  }

  function serverAck(t: Thread) {
    const fbid = String(nextFbid.current++);
    const out = normalizeIncoming(
      { actions: [{ action_type: 'send-message', thread_fbid: fbid, client_thread_id: t.clientId }], pinned_thread_ids: [fbid] },
      map,
    );
    add(`server trả lời lần gửi tin: thread_fbid=${fbid}, client_thread_id=${t.clientId}`);
    add(`sau khi chuẩn hoá: thread_id=${out.actions[0].thread_id}, ghim=${out.pinned_thread_ids.join(', ')}`, 'ok');
    force((n) => n + 1);
  }

  function serverPush() {
    const known = threads.find((t) => map.serverIdNow(t.clientId));
    const fbids = [known ? map.serverIdNow(known.clientId)! : '1234', '555'];
    const out = normalizeIncoming({ pinned_thread_ids: fbids, delivery_receipts: [{ other_user_fbid: '100004', time: 1 }, { thread_fbid: fbids[0], time: 2 }] }, map);
    add(`gói tin từ server: ghim [${fbids.join(', ')}] → [${out.pinned_thread_ids.join(', ')}]`, 'ok');
    add(`đã giao: ${Object.keys(out.delivery_receipts).join(', ')}`, 'ok');
  }

  let key = '';
  try {
    key = isValidId(a) && /^\d+$/.test(viewer) ? pairKey(a, viewer) : 'id không hợp lệ';
  } catch (e) {
    key = (e as Error).message;
  }

  return (
    <div className='page'>
      <p className='hint'>Cả ứng dụng chỉ dùng id phía client. Nhóm tạo ở client mang id tạm root:… cho tới khi server trả lời lần gửi tin đầu tiên; lúc đó bảng hai chiều nối hai id và mọi việc đang chờ được chạy.</p>
      <div className='toolbar'>
        <button className='btn primary' onClick={createGroup}>
          Tạo nhóm ở client
        </button>
        <button className='btn' onClick={serverPush}>
          Server đẩy gói tin
        </button>
        <button
          className='btn'
          onClick={() => {
            map.reset();
            clear();
            setThreads([{ clientId: 'user:100004', title: 'Lan (hai người)' }]);
          }}
        >
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Cuộc trò chuyện' value={threads.length} />
        <Stat label='Việc đang chờ id' value={map.pendingCount()} />
      </div>
      <div className='grid' style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
        {threads.map((t) => {
          const sid = map.serverIdNow(t.clientId);
          return (
            <div key={t.clientId} className={`card${sid || parseId(t.clientId).type === 'user' ? ' active' : ''}`}>
              <b>{t.title}</b>
              <div className='muted' style={{ fontSize: 12 }}>
                client: {t.clientId}
                <br />
                server: {sid ?? (parseId(t.clientId).type === 'user' ? '(không cần)' : 'chưa có')}
              </div>
              <div className='toolbar' style={{ marginTop: 6 }}>
                <button className='btn' onClick={() => copyLink(t)}>
                  Sao chép liên kết
                </button>
                {parseId(t.clientId).type === 'root' && !sid && (
                  <button className='btn' onClick={() => serverAck(t)}>
                    Server xác nhận
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className='toolbar'>
        <label>
          Id cuộc trò chuyện <input value={a} onChange={(e) => setA(e.target.value)} size={14} />
        </label>
        <label>
          Id người xem <input value={viewer} onChange={(e) => setViewer(e.target.value)} size={10} />
        </label>
        <span>
          khoá cặp: <b>{key}</b>
        </span>
      </div>
      <Log lines={lines} />
    </div>
  );
}
