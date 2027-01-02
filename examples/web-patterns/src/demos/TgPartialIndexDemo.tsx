import { useEffect, useRef, useState } from 'react';
import { countKind, latestByIndex, latestByScan, message, openMessages, saveAll, type Kind } from '../lib/tgPartialIndex';
import { Bars, ms, num, useRun, type Bar } from './tgPerf';

const NAME = 'tg-partial-index-demo';
const COUNT = 30_000;
const LIMIT = 50;

/** cứ 100 tin có 1 ảnh, 1.000 tin có 1 file */
const kindsOf = (id: number): Kind[] => [...(id % 100 === 0 ? (['photo'] as const) : []), ...(id % 1000 === 7 ? (['file'] as const) : []), ...(id % 37 === 0 ? (['link'] as const) : [])];

const remove = () =>
  new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(NAME);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });

export default function TgPartialIndexDemo() {
  const db = useRef<IDBDatabase | null>(null);
  const [ready, setReady] = useState('');
  const [kind, setKind] = useState<Kind>('photo');
  const [result, setResult] = useState<{ time: Bar[]; read: Bar[]; total: number }>();

  useEffect(
    () => () => {
      db.current?.close();
      if (db.current) void remove();
    },
    [],
  );

  const fill = useRun(async () => {
    db.current?.close();
    await remove();
    const opened = await openMessages(NAME);
    db.current = opened;
    const start = performance.now();
    await saveAll(opened, Array.from({ length: COUNT }, (_, id) => message(7, id, `Tin số ${id}: mai họp lúc ba giờ nhé`, kindsOf(id))));
    setReady(`Đã ghi ${num(COUNT)} tin trong ${ms(performance.now() - start)}.`);
  });

  const search = useRun(async () => {
    const opened = db.current!;
    const clock = async <T,>(job: () => Promise<T>) => {
      const start = performance.now();
      return { value: await job(), time: performance.now() - start };
    };
    const total = await countKind(opened, 7, kind);
    const scan = await clock(() => latestByScan(opened, 7, kind, LIMIT));
    const index = await clock(() => latestByIndex(opened, 7, kind, LIMIT));
    if (scan.value.found.map((m) => m.id).join() !== index.value.found.map((m) => m.id).join()) throw new Error('hai cách ra kết quả khác nhau');
    setResult({
      total,
      time: [
        { label: 'đọc rồi tự lọc', value: scan.time, tone: 'err' },
        { label: 'qua chỉ mục', value: index.time, tone: 'ok' },
      ],
      read: [
        { label: 'đọc rồi tự lọc', value: scan.value.visited, text: num(scan.value.visited), tone: 'err' },
        { label: 'qua chỉ mục', value: index.value.visited, text: num(index.value.visited), tone: 'ok' },
      ],
    });
  });

  return (
    <div className='page'>
      <h1>{LIMIT} tin gần nhất có ảnh</h1>
      <p className='hint'>Một chat {num(COUNT)} tin trong IndexedDB: 1% có ảnh, 0,1% có file. Dữ liệu tạm, tự xoá khi bạn rời trang.</p>
      <div className='toolbar'>
        {fill.button(ready ? 'Tạo lại' : '1. Tạo dữ liệu')}
        {ready && !fill.busy && (
          <>
            <select aria-label='Loại tin' value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              <option value='photo'>ảnh</option>
              <option value='file'>file</option>
              <option value='link'>link</option>
            </select>
            {search.button('2. Tìm')}
          </>
        )}
      </div>
      {ready && <p className='hint'>{ready}</p>}
      {result && <Bars bars={result.time} title='Thời gian tìm' />}
      {result && <Bars bars={result.read} title='Số tin phải đọc' />}
      {result && <p className='hint'>Chat này có {num(result.total)} tin loại đó. Con số lấy từ chỉ mục, không đọc tin nào.</p>}
    </div>
  );
}
