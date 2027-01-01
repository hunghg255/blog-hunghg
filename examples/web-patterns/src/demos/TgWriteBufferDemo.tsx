import { useState } from 'react';
import { idbStore, openStore, WriteBuffer } from '../lib/tgWriteBuffer';
import { Bars, ms, num, useRun, type Bar } from './tgPerf';

const COUNT = 1000;
const NAME = 'tg-write-buffer-demo';
const value = (i: number) => ({ id: i, title: `Cuộc trò chuyện ${i}`, unread: i % 9, draft: 'đang viết dở…' });

const remove = () =>
  new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(NAME);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });

export default function TgWriteBufferDemo() {
  const [bars, setBars] = useState<Bar[]>([]);
  const [note, setNote] = useState('');
  const { button } = useRun(async () => {
    await remove();
    const db = await openStore(NAME);
    try {
      const store = idbStore<ReturnType<typeof value>>(db);
      const one = (i: number) => store.commit(new Map([[`chat${i}`, value(i)]]));
      const clock = async (job: () => Promise<unknown>) => {
        const start = performance.now();
        await job();
        return performance.now() - start;
      };
      const result: Bar[] = [];
      result.push({
        label: 'chờ từng lần ghi',
        tone: 'err',
        value: await clock(async () => {
          for (let i = 0; i < COUNT; i++) await one(i);
        }),
      });
      setBars([...result]);
      result.push({ label: `${num(COUNT)} giao dịch cùng lúc`, value: await clock(() => Promise.all(Array.from({ length: COUNT }, (_, i) => one(i)))) });
      setBars([...result]);
      const buffer = new WriteBuffer(store);
      result.push({
        label: 'gom 100 lần hoặc 10 ms',
        tone: 'ok',
        value: await clock(() => Promise.all(Array.from({ length: COUNT }, (_, i) => buffer.set(`chat${i}`, value(i))))),
      });
      setBars([...result]);
      const start = performance.now();
      const done = buffer.set('chat1', { ...value(1), draft: 'vừa sửa' });
      const seen = await buffer.get('chat1');
      const readAt = performance.now() - start;
      await done;
      setNote(`${buffer.commits} giao dịch cho ${num(COUNT + 1)} lần ghi. Đọc lại ngay sau khi ghi thấy "${seen?.draft}" sau ${ms(readAt)}, trước khi nó xuống đĩa.`);
    } finally {
      db.close();
      await remove();
    }
  });

  return (
    <div className='page'>
      <h1>{num(COUNT)} lần ghi nhỏ vào IndexedDB</h1>
      <p className='hint'>Ghi thật vào một cơ sở dữ liệu tạm trong trình duyệt của bạn, xong thì xoá.</p>
      <div className='toolbar'>{button()}</div>
      {bars.length > 0 && <Bars bars={bars} title='Tới khi mọi thứ đã lưu' />}
      {note && <p className='hint'>{note}</p>}
    </div>
  );
}
