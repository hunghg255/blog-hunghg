import { useState } from 'react';
import { answer, itemsHash, type Item } from '../lib/tgListHash';
import { Log, Stat, useLog } from './shared';
import './TgListHashDemo.css';

interface Pack extends Item {
  title: string;
}
const ICONS = ['🐱', '🐶', '🦊', '🐼', '🐸', '🐵', '🦁', '🐯'];
const initial: Pack[] = ICONS.map((icon, i) => ({ id: 5_481_000_000 + i * 7919, version: 1, title: `${icon} Bộ ${i + 1}` }));
const size = (value: unknown) => JSON.stringify(value, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)).length;

export default function TgListHashDemo() {
  const [server, setServer] = useState(initial);
  const [client, setClient] = useState<Pack[]>([]);
  const [traffic, setTraffic] = useState({ sent: 0, naive: 0 });
  const { lines, add } = useLog(10);

  const sync = () => {
    const hash = client.length ? itemsHash(client) : 0n;
    const reply = answer(server, hash);
    setTraffic((t) => ({ sent: t.sent + size(reply), naive: t.naive + size({ kind: 'full', items: server }) }));
    if (reply.kind === 'full') setClient(reply.items);
    add(`gửi ${hash} → ${reply.kind === 'full' ? `cả danh sách, ${size(reply)} byte` : `không đổi, ${size(reply)} byte`}`, reply.kind === 'full' ? 'warn' : 'ok');
  };

  const swap = () =>
    setServer((list) => {
      const i = Math.floor(Math.random() * (list.length - 1));
      return list.map((pack, n) => (n === i ? list[i + 1] : n === i + 1 ? list[i] : pack));
    });
  const rename = () =>
    setServer((list) => {
      const i = Math.floor(Math.random() * list.length);
      return list.map((pack, n) => (n === i ? { ...pack, version: pack.version + 1, title: `${pack.title.split(' · ')[0]} · v${pack.version + 1}` } : pack));
    });

  const column = (title: string, list: Pack[]) => (
    <div>
      <b>{title}</b>
      <ol className='tglh-list'>
        {list.map((pack) => (
          <li key={pack.id}>{pack.title}</li>
        ))}
      </ol>
      <code>{list.length ? itemsHash(list).toString() : '0'}</code>
    </div>
  );

  return (
    <div className='page'>
      <h1>"Của tôi băm ra số này, có gì mới không?"</h1>
      <p className='hint'>Đồng bộ vài lần khi chưa ai đổi gì, rồi đổi thứ tự hoặc đổi tên trên server và đồng bộ lại.</p>
      <div className='toolbar'>
        <button className='primary' onClick={sync}>
          Đồng bộ
        </button>
        <button onClick={swap}>Server đổi chỗ hai bộ</button>
        <button onClick={rename}>Server đổi tên một bộ</button>
        <button onClick={() => setServer((list) => (list.length > 2 ? list.slice(0, -1) : initial))}>Server xoá một bộ</button>
      </div>
      <div className='tglh-cols'>
        {column('Server', server)}
        {column('Máy bạn', client)}
      </div>
      <div className='stats'>
        <Stat label='byte đã nhận' value={traffic.sent.toLocaleString('vi-VN')} />
        <Stat label='nếu luôn tải cả danh sách' value={traffic.naive.toLocaleString('vi-VN')} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
