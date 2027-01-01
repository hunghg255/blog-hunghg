import { useRef, useState } from 'react';
import { ChatList, isBefore, type Chat } from '../lib/tgChatFrontier';
import { Stat } from './shared';
import './TgChatFrontierDemo.css';

const NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Khoa', 'Lan', 'Minh', 'Nga', 'Oanh', 'Phúc', 'Quân', 'Sơn', 'Thảo', 'Uyên', 'Vy', 'Xuân', 'Yến', 'Tú', 'Đạt', 'Hoa', 'Long', 'My'];
const createServer = (): Chat[] => NAMES.map((title, i) => ({ id: i + 1, title, date: 1000 - i * 10 }));
const ordered = (chats: Iterable<Chat>) => [...chats].sort((a, b) => (isBefore(a, b) ? -1 : 1));
const PAGE = 5;

export default function TgChatFrontierDemo() {
  const server = useRef(createServer());
  const list = useRef(new ChatList());
  const naive = useRef(new Map<number, Chat>());
  const shown = useRef({ good: [] as number[], bad: [] as number[] });
  const [inserted, setInserted] = useState({ good: 0, bad: 0 });
  const [, render] = useState(0);

  /** Đếm số chat chen vào giữa phần đã hiện mà không phải do chính nó vừa có tin mới. */
  const audit = (bumped?: number) => {
    const count = (before: number[], after: number[]) => {
      const last = Math.max(0, ...after.map((id, i) => (before.includes(id) ? i + 1 : 0)));
      return after.slice(0, last).filter((id) => !before.includes(id) && id !== bumped).length;
    };
    const good = list.current.visible().map((chat) => chat.id);
    const bad = ordered(naive.current.values()).map((chat) => chat.id);
    // tính xong mới đưa vào setInserted: hàm cập nhật chạy sau, lúc đó shown.current đã là bản mới
    const added = { good: count(shown.current.good, good), bad: count(shown.current.bad, bad) };
    setInserted((prev) => ({ good: prev.good + added.good, bad: prev.bad + added.bad }));
    shown.current = { good, bad };
    render((n) => n + 1);
  };

  const loadPage = () => {
    const page = ordered(server.current)
      .filter((chat) => isBefore(list.current.cursor, chat))
      .slice(0, PAGE);
    list.current.addPage(page, page.length < PAGE);
    for (const chat of page) naive.current.set(chat.id, chat);
    audit();
  };

  const update = (bump: boolean) => {
    // một chat ở sâu bên dưới, chưa tải tới
    const hidden = server.current.filter((chat) => !list.current.visible().some((v) => v.id === chat.id));
    const target = hidden[Math.floor(hidden.length * 0.6)];
    if (!target) return;
    const next = { ...target, title: bump ? target.title : `${target.title.replace(' ✎', '')} ✎`, date: bump ? Math.max(...server.current.map((c) => c.date)) + 5 : target.date };
    server.current = server.current.map((chat) => (chat.id === next.id ? next : chat));
    list.current.addUpdate(next);
    naive.current.set(next.id, next);
    audit(next.id);
  };

  const reset = () => {
    server.current = createServer();
    list.current = new ChatList();
    naive.current.clear();
    shown.current = { good: [], bad: [] };
    setInserted({ good: 0, bad: 0 });
  };

  const rows = (chats: Chat[]) =>
    chats.map((chat) => (
      <li key={chat.id}>
        <span>{chat.title}</span>
        <small className='muted'>{chat.date}</small>
      </li>
    ));
  const held = list.current.held();

  return (
    <div className='page'>
      <h1>Hiện tới chỗ chắc chắn, giấu phần còn lại</h1>
      <p className='hint'>Tải một trang, cho một chat cũ đổi tên, rồi tải tiếp. Bên trái chat nhảy vào giữa danh sách đang đọc, bên phải thì không.</p>
      <div className='toolbar'>
        <button className='primary' onClick={loadPage} disabled={list.current.isComplete}>
          Tải {PAGE} chat nữa
        </button>
        <button onClick={() => update(false)}>Chat cũ đổi tên</button>
        <button onClick={() => update(true)}>Chat cũ có tin mới</button>
        <button onClick={reset}>Làm lại</button>
      </div>
      <div className='tgcfr-cols'>
        <div>
          <Stat label='hiện hết những gì biết: số lần bị chen ngang' value={<b className={inserted.bad ? 'err' : ''}>{inserted.bad}</b>} />
          <ul>{rows(ordered(naive.current.values()))}</ul>
        </div>
        <div>
          <Stat label='chỉ hiện tới mốc: số lần bị chen ngang' value={<b className='ok'>{inserted.good}</b>} />
          <ul>
            {rows(list.current.visible())}
            {held.length > 0 && <li className='held'>mốc · đang giấu: {held.map((chat) => chat.title).join(', ')}</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
