import { useRef, useState } from 'react';
import { Binlog, type Disk } from '../lib/tgBinlog';
import { Log, Stat, useLog } from './shared';
import './TgBinlogDemo.css';

function createDisk() {
  const disk = {
    bytes: new Uint8Array(),
    read: () => disk.bytes,
    append(more: Uint8Array) {
      const next = new Uint8Array(disk.bytes.length + more.length);
      next.set(disk.bytes);
      next.set(more, disk.bytes.length);
      disk.bytes = next;
    },
    truncate: (size: number) => void (disk.bytes = disk.bytes.slice(0, size)),
    replace: (next: Uint8Array) => void (disk.bytes = next.slice()),
  };
  return disk satisfies Disk;
}

const AN = 1;
const BINH = 2;
const money = (log: Binlog, id: number) => Number(log.get(id));

export default function TgBinlogDemo() {
  const disk = useRef<ReturnType<typeof createDisk>>(undefined);
  const log = useRef<Binlog>(undefined);
  if (!disk.current || !log.current) {
    disk.current = createDisk();
    log.current = new Binlog(disk.current);
    log.current.write([
      { id: AN, value: '100' },
      { id: BINH, value: '100' },
    ]);
  }
  const [, render] = useState(0);
  const { lines, add } = useLog(12);
  const refresh = () => render((n) => n + 1);

  const transfer = () => {
    const l = log.current!;
    const amount = 1 + Math.floor(Math.random() * 20);
    const [from, to] = Math.random() < 0.5 ? [AN, BINH] : [BINH, AN];
    if (money(l, from) < amount) return 0;
    // hai thay đổi, một giao dịch
    l.write([
      { id: from, value: String(money(l, from) - amount) },
      { id: to, value: String(money(l, to) + amount) },
    ]);
    return amount;
  };

  const crash = () => {
    const d = disk.current!;
    const before = d.bytes.length;
    const rewrites = log.current!.stats.rewrites;
    transfer();
    const added = d.bytes.length - before;
    if (log.current!.stats.rewrites !== rewrites || added <= 0) return refresh(); // vừa viết lại file, không có gì để cắt
    // điện mất khi mới ghi được một phần: cắt ở một byte ngẫu nhiên
    const kept = Math.floor(Math.random() * added);
    d.truncate(before + kept);
    log.current = new Binlog(d);
    const total = money(log.current, AN) + money(log.current, BINH);
    add(`mất điện sau ${kept}/${added} byte → mở lại, bỏ ${log.current.stats.droppedBytes} byte đuôi, tổng tiền ${total}`, total === 200 ? 'ok' : 'err');
    refresh();
  };

  const many = () => {
    const before = log.current!.stats.rewrites;
    for (let i = 0; i < 200; i++) transfer();
    add(`200 lần chuyển tiền, viết lại file ${log.current!.stats.rewrites - before} lần`);
    refresh();
  };

  const l = log.current;
  const { file, live } = l.size;
  return (
    <div className='page'>
      <h1>Rút điện lúc nào cũng được</h1>
      <p className='hint'>An và Bình có tổng cộng 200 đồng. Mỗi lần chuyển là hai bản ghi trong một giao dịch. Ổ đĩa ở đây là một mảng byte trong bộ nhớ.</p>
      <div className='toolbar'>
        <button
          className='primary'
          onClick={() => {
            add(`chuyển ${transfer()} đồng`);
            refresh();
          }}
        >
          Chuyển tiền
        </button>
        <button onClick={crash}>Rút điện giữa lúc ghi</button>
        <button onClick={many}>Chuyển 200 lần</button>
      </div>
      <div className='stats'>
        <Stat label='An' value={l.get(AN)} />
        <Stat label='Bình' value={l.get(BINH)} />
        <Stat label='tổng (phải là 200)' value={<span className='ok'>{money(l, AN) + money(l, BINH)}</span>} />
      </div>
      <div className='tgbl-bar' title='phần còn dùng trong file'>
        <i style={{ width: `${Math.min(100, (live / Math.max(file, 1)) * 100)}%` }} />
      </div>
      <p className='hint'>
        File {file.toLocaleString('vi-VN')} byte, còn dùng {live} byte. Phí quá nhiều thì viết lại.
      </p>
      <pre className='tgbl-hex'>{Array.from(disk.current.bytes.slice(-96), (b) => b.toString(16).padStart(2, '0')).join(' ')}</pre>
      <Log lines={lines} />
    </div>
  );
}
