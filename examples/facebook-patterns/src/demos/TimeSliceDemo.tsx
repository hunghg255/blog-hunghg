import { useEffect, useMemo, useState } from 'react';
import { createTimeSlice, type SliceRecord } from '../lib/timeSlice';
import { Log, useLog } from './shared';

export default function TimeSliceDemo() {
  const { lines, add } = useLog(60);
  const [records, setRecords] = useState<SliceRecord[]>([]);
  const [observe, setObserve] = useState(true);
  const ts = useMemo(() => createTimeSlice({ bufferSize: 20, onError: (e, n) => add(`Lỗi trong "${n}": ${(e as Error).message} (đã báo, không ném ra ngoài)`, 'err') }), [add]);
  const obsOn = useMemo(() => ({ v: true }), []);
  obsOn.v = observe;

  useEffect(
    () =>
      ts.addObserver({
        order: 1,
        before: (c) => obsOn.v && add(`  ▶ ${c.name} #${c.id}${c.isRoot ? ' (gốc)' : ''}${c.rootId ? ` · sinh ra từ #${c.rootId}` : ''}${c.isEdgeContinuation ? ' · tiếp nối' : ''}`),
        after: (c) => obsOn.v && add(`  ◀ ${c.name} #${c.id}`),
      }),
    [ts, add, obsOn],
  );

  const refresh = () => setTimeout(() => setRecords(ts.records()), 400);

  const click = ts.guard(() => {
    add(`Ngăn xếp: ${ts.nameStack().join(' › ')}`);
    setTimeout(ts.guard(() => add(`Ngăn xếp: ${ts.nameStack().join(' › ')}`), 'setTimeout 100'), 100);
    const then = ts.continuation('promise.then');
    Promise.resolve().then(() => then(() => add('then chạy trong ngữ cảnh con của click')));
    const inner = ts.guard(() => add(`Ngăn xếp: ${ts.nameStack().join(' › ')}`), 'tính layout');
    inner();
  }, 'click: Thích');

  const interval = ts.guard(() => {
    let n = 0;
    const tick = ts.guard(() => {
      add(`tick lần ${ts.getContext()!.executionNumber}`);
      if (++n === 3) clearInterval(id);
    }, 'setInterval');
    const id = setInterval(tick, 80);
  }, 'click: Tự làm mới');

  const boom = ts.guard(() => {
    throw new Error('không đọc được trường id');
  }, 'click: Lỗi');

  return (
    <div className='page'>
      <p className='hint'>
        Mỗi callback được bọc lúc đăng ký. Khi chạy, nó biết callback gốc nào đã sinh ra mình (kể cả qua setTimeout, promise), nên một lỗi hay một đoạn
        chậm trong timeout có thể quy về đúng cú click.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => (click(), refresh())}>
          Bấm Thích
        </button>
        <button className='btn' onClick={() => (interval(), refresh())}>
          Tự làm mới 3 lần
        </button>
        <button className='btn' onClick={() => (boom(), refresh())}>
          Callback lỗi
        </button>
        <label className='switch'>
          <input type='checkbox' checked={observe} onChange={(e) => setObserve(e.target.checked)} /> Observer ghi trước/sau
        </label>
      </div>
      <table className='card' style={{ width: '100%', fontSize: 13 }}>
        <thead>
          <tr>
            <th align='left'>Ngữ cảnh gốc đã ghi</th>
            <th>id</th>
            <th>sinh ra từ</th>
            <th>tiếp nối</th>
            <th>ms</th>
          </tr>
        </thead>
        <tbody>
          {records.slice(-8).map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td align='center'>#{r.id}</td>
              <td align='center'>{r.rootId ? `#${r.rootId}` : '—'}</td>
              <td align='center'>{r.isEdgeContinuation ? 'có' : ''}</td>
              <td align='center'>{(r.end - r.begin).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Log lines={lines} />
    </div>
  );
}
