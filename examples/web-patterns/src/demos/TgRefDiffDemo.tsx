import { useMemo, useRef, useState } from 'react';
import { FolderIndex, type Chat, type ChatsById, type Folder, type Work } from '../lib/tgRefDiff';
import { Stat } from './shared';
import './TgRefDiffDemo.css';

const COUNT = 5000;
const FOLDERS: (Folder & { name: string })[] = [
  { id: 'all', name: 'Tất cả', matches: () => true },
  { id: 'unread', name: 'Chưa đọc', matches: (chat) => chat.unread > 0 },
  { id: 'groups', name: 'Nhóm', matches: (chat) => chat.isGroup },
  { id: 'people', name: 'Cá nhân', matches: (chat) => !chat.isGroup },
  { id: 'loud', name: 'Không tắt tiếng', matches: (chat) => !chat.isMuted },
];

const makeChats = (): ChatsById =>
  Object.fromEntries(
    Array.from({ length: COUNT }, (_, i) => {
      const id = `c${i}`;
      return [id, { id, isGroup: i % 3 === 0, isMuted: i % 4 === 0, unread: i % 9 === 0 ? 1 : 0, lastAt: COUNT - i }];
    }),
  );

export default function TgRefDiffDemo() {
  const index = useMemo(() => new FolderIndex(FOLDERS), []);
  const initial = useMemo(makeChats, []);
  const chatsRef = useRef(initial);
  const clockRef = useRef(COUNT + 1);
  const [mutate, setMutate] = useState(false);
  const [info, setInfo] = useState(() => {
    index.update(initial);
    return { work: undefined as Work | undefined, diffMs: 0, fullMs: 0, wrong: false };
  });

  const apply = (ids: string[], patch: (chat: Chat) => Partial<Chat>) => {
    const next: Record<string, Chat> = { ...chatsRef.current };
    for (const id of ids) {
      if (mutate) Object.assign(next[id], patch(next[id])); // lỗi cố ý: sửa ngay trong object cũ
      else next[id] = { ...next[id], ...patch(next[id]) };
    }
    chatsRef.current = next;

    const diffAt = performance.now();
    const work = index.update(next);
    const diffMs = performance.now() - diffAt;

    const fullAt = performance.now();
    const fresh = new FolderIndex(FOLDERS);
    fresh.update(next);
    const fullMs = performance.now() - fullAt;

    const wrong = FOLDERS.some(({ id }) => index.get(id)?.orderedIds.join() !== fresh.get(id)?.orderedIds.join());
    setInfo({ work, diffMs, fullMs, wrong });
  };

  const pick = (count: number) => Array.from({ length: count }, () => `c${Math.floor(Math.random() * COUNT)}`);

  return (
    <div className='page tgrd'>
      <h1>Chỉ tính lại thứ đã đổi, nhờ so tham chiếu</h1>
      <p className='hint'>
        {COUNT.toLocaleString('vi-VN')} chat, {FOLDERS.length} thư mục. Mỗi lần bấm, demo tính bằng cả hai cách rồi đối chiếu kết
        quả.
      </p>
      <div className='toolbar'>
        <button
          className='primary'
          onClick={() => apply(pick(1), (chat) => ({ unread: chat.unread + 1, lastAt: clockRef.current++ }))}
        >
          1 tin mới
        </button>
        <button onClick={() => apply(pick(20), (chat) => ({ unread: chat.unread + 1, lastAt: clockRef.current++ }))}>
          20 tin mới
        </button>
        <button onClick={() => apply(pick(1), (chat) => ({ isMuted: !chat.isMuted }))}>Đổi tắt tiếng một chat</button>
        <label className='switch'>
          <input type='checkbox' checked={mutate} onChange={(e) => setMutate(e.target.checked)} /> Sửa state tại chỗ (sai)
        </label>
      </div>
      <div className='stats'>
        <Stat label='chat xét lại' value={info.work?.recomputed ?? '–'} />
        <Stat label='thư mục dựng lại' value={info.work?.rebuilt ?? '–'} />
        <Stat label='tính phần đổi' value={info.work ? `${info.diffMs.toFixed(2)}ms` : '–'} />
        <Stat label='tính lại hết' value={info.work ? `${info.fullMs.toFixed(2)}ms` : '–'} />
      </div>
      {info.work && (
        <p className={info.wrong ? 'err' : 'ok'}>
          {info.wrong
            ? 'Hai cách ra kết quả khác nhau: state bị sửa tại chỗ nên so tham chiếu không thấy gì đổi.'
            : 'Hai cách ra cùng kết quả.'}
        </p>
      )}
      <div className='tgrd-folders'>
        {FOLDERS.map((folder) => {
          const result = index.get(folder.id);
          return (
            <section key={folder.id} className='card'>
              <b>{folder.name}</b>
              <small>
                {result?.orderedIds.length.toLocaleString('vi-VN')} chat, {result?.unreadChats.toLocaleString('vi-VN')} chưa đọc
              </small>
              <code>{result?.orderedIds.slice(0, 4).join(', ')}…</code>
            </section>
          );
        })}
      </div>
    </div>
  );
}
