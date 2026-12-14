import { useState } from 'react';
import { deserialize, emptyState, normalize, serialize, type Detail, type Filter, type Folder, type Master, type ViewState } from '../lib/viewStateUrl';
import { Stat } from './shared';

const THREADS = [
  { key: '1001', name: 'Mẹ' },
  { key: '1002', name: 'Nhóm Đà Lạt' },
  { key: '1003', name: 'Anh Tuấn' },
];

function sameState(a: ViewState, b: ViewState) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export default function ViewStateUrlDemo() {
  const [state, setState] = useState<ViewState>({ ...emptyState(), extra: { ref: 'bookmark' } });
  const [typed, setTyped] = useState('/messages/requests/t/1002?filter=hacker&threadIDs=[1,"x"]&utm=mail');
  const url = serialize(state);
  const back = deserialize(url);
  const roundTrip = back.ok && sameState(back.state, normalize(state));
  const parsed = deserialize(typed);
  const set = (patch: Partial<ViewState>) => setState((s) => ({ ...s, ...patch }));

  return (
    <div className='page'>
      <p className='hint'>
        Bấm quanh giao diện giả bên dưới: mọi trạng thái màn hình được ghi thành URL, và URL đọc ngược lại đúng trạng thái đó (đã chuẩn hoá). Tham số lạ như{' '}
        <code>ref</code> được giữ nguyên. Ô cuối cho bạn gõ một URL bất kỳ để xem bộ đọc xử lý dữ liệu xấu thế nào.
      </p>
      <div className='toolbar'>
        {(['recent', 'people', 'search', 'search-messages'] as Master[]).map((m) => (
          <button key={m} className={`btn ${state.master === m ? 'primary' : ''}`} onClick={() => set({ master: m, query: m.startsWith('search') ? state.query ?? 'bánh mì' : null })}>
            {m}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {(['inbox', 'requests', 'archived', 'folder'] as Folder[]).map((f) => (
          <button key={f} className={`btn ${state.folder === f ? 'primary' : ''}`} onClick={() => set({ folder: f, folderKey: f === 'folder' ? 'chợ đồ cũ' : null })}>
            {f}
          </button>
        ))}
        <select value={state.filter} onChange={(e) => set({ filter: e.target.value as Filter })}>
          <option value='all'>tất cả</option>
          <option value='unread'>chưa đọc</option>
          <option value='groups'>nhóm</option>
        </select>
        {state.query != null && <input value={state.query} onChange={(e) => set({ query: e.target.value })} style={{ width: 120 }} />}
      </div>
      <div className='toolbar'>
        {THREADS.map((t) => (
          <button
            key={t.key}
            className={`btn ${state.threadKey === t.key && state.detail === 'thread' ? 'primary' : ''}`}
            onClick={() => set({ detail: 'thread' as Detail, threadKey: t.key })}
          >
            {t.name}
          </button>
        ))}
        <button className={`btn ${state.detail === 'compose' ? 'primary' : ''}`} onClick={() => set({ detail: 'compose', threadKey: null })}>
          Soạn tin mới
        </button>
        <button className={`btn ${state.detail === 'gallery' ? 'primary' : ''}`} onClick={() => set({ detail: 'gallery', threadKey: null })}>
          Thư viện ảnh
        </button>
      </div>
      <div className='card' style={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>
        {url}
      </div>
      <div className='stats'>
        <Stat label='Đọc lại' value={<span className={roundTrip ? 'ok' : 'err'}>{roundTrip ? 'khớp trạng thái' : 'lệch'}</span>} />
        <Stat label='Độ dài URL' value={url.length} />
      </div>
      <label className='muted'>Gõ một URL để đọc:</label>
      <input value={typed} onChange={(e) => setTyped(e.target.value)} style={{ width: '100%', fontFamily: 'monospace' }} />
      <div className='card' style={{ fontSize: 12 }}>
        {parsed.ok ? (
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(parsed.state, null, 1)}</pre>
        ) : (
          <span className='warn'>Không phải URL của Messenger: trả về trạng thái "không ở Messenger"</span>
        )}
      </div>
      {parsed.ok && (
        <div className='toolbar'>
          <button className='btn' onClick={() => setState(parsed.state)}>
            Mở trạng thái này
          </button>
        </div>
      )}
    </div>
  );
}
