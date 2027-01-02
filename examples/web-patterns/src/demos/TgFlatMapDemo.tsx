import { useState } from 'react';
import { FlatMap } from '../lib/tgFlatMap';
import { Bars, breathe, mb, num, timed, useRun, type Bar } from './tgPerf';

interface Target {
  set(key: number, value: number): unknown;
  get(key: number): number | undefined;
  delete(key: number): boolean;
}

/** id kiểu Telegram: lớn hơn 2^32 */
const makeIds = (count: number) => Float64Array.from({ length: count }, () => Math.floor(Math.random() * 2 ** 44) + 2 ** 33);

function bench(make: () => Target, ids: Float64Array, others: Float64Array) {
  let map = make();
  let sink = 0;
  const fill = timed(() => {
    map = make();
    for (let i = 0; i < ids.length; i++) map.set(ids[i], i);
  }, 3);
  const hit = timed(() => {
    for (let i = 0; i < ids.length; i++) sink += map.get(ids[i])!;
  }, 3);
  const miss = timed(() => {
    for (let i = 0; i < others.length; i++) if (map.get(others[i]) !== undefined) sink++;
  }, 3);
  return { times: [fill, hit, miss], map, sink };
}

export default function TgFlatMapDemo() {
  const [count, setCount] = useState(300_000);
  const [groups, setGroups] = useState<{ title: string; bars: Bar[] }[]>([]);
  const [bytes, setBytes] = useState(0);
  const { busy, button } = useRun(async () => {
    const ids = makeIds(count);
    const others = makeIds(count);
    const native = bench(() => new Map<number, number>(), ids, others);
    await breathe();
    const flat = bench(() => new FlatMap(), ids, others);
    setBytes((flat.map as FlatMap).bytes);
    setGroups(
      ['Ghi tất cả', 'Tìm khoá có thật', 'Tìm khoá không có'].map((title, i) => ({
        title,
        bars: [
          { label: 'Map', value: native.times[i] },
          { label: 'FlatMap', value: flat.times[i], tone: 'ok' },
        ],
      })),
    );
  });

  return (
    <div className='page'>
      <h1>Map và bảng băm phẳng</h1>
      <p className='hint'>Khoá là id người dùng lớn hơn 2³², giá trị là một chỉ số. Đo thật trên máy bạn, lấy trung vị 3 lần.</p>
      <div className='toolbar'>
        <label className='switch'>
          Số khoá
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={busy}>
            {[1_000, 30_000, 300_000, 1_000_000].map((n) => (
              <option key={n} value={n}>
                {num(n)}
              </option>
            ))}
          </select>
        </label>
        {button()}
      </div>
      {groups.map((group) => (
        <Bars key={group.title} {...group} />
      ))}
      {bytes > 0 && <p className='hint'>FlatMap đang giữ {mb(bytes)} trong hai typed array. Bộ nhớ của Map thì JavaScript không tự đo được.</p>}
    </div>
  );
}
