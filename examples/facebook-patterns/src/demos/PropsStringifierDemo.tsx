import { useRef, useState } from 'react';
import { makeStringifier } from '../lib/propsStringifier';
import { Log, Stat, useLog } from './shared';

type Props = { ids: unknown; filter: unknown };

export default function PropsStringifierDemo() {
  const { lines, add, clear } = useLog(30);
  const [legacy, setLegacy] = useState(false);
  const [weak, setWeak] = useState(false);
  const [counts, setCounts] = useState({ compute: 0, hit: 0 });
  const st = useRef<{ key: (p: Props) => string; cache: Map<string, number>; ids: number[]; filter: object } | null>(null);
  const get = () =>
    (st.current ??= {
      key: makeStringifier<Props>((p) => [p.ids, p.filter], { legacy, store: weak ? 'weak' : 'lru', arrayDepth: 2 }),
      cache: new Map(),
      ids: [1, 2, 3],
      filter: { status: 'active' },
    });

  // "selector" tốn kém, cache theo khoá của props
  const select = (label: string, p: Props) => {
    const s = get();
    const k = s.key(p);
    const hit = s.cache.has(k);
    if (!hit) s.cache.set(k, Array.isArray(p.ids) ? p.ids.length : 0);
    setCounts((c) => ({ compute: c.compute + (hit ? 0 : 1), hit: c.hit + (hit ? 1 : 0) }));
    add(`${label} → ${k.replace(/⁣k7Qp/g, '#')} ${hit ? '(trúng cache)' : '(tính lại)'}`, hit ? 'ok' : 'warn');
  };

  const reset = (l = legacy, w = weak) => {
    st.current = null;
    setLegacy(l);
    setWeak(w);
    setCounts({ compute: 0, hit: 0 });
    clear();
  };
  return (
    <div className='page'>
      <p className='hint'>Selector nhận props {'{ ids, filter }'} và cache kết quả theo khoá chuỗi. Mảng được so theo nội dung, object khác theo danh tính.</p>
      <div className='toolbar'>
        <button className='btn' onClick={() => select('cùng mảng, cùng object', { ids: get().ids, filter: get().filter })}>
          Cùng props
        </button>
        <button className='btn' onClick={() => select('mảng mới cùng nội dung', { ids: [...get().ids], filter: get().filter })}>
          Mảng mới cùng nội dung
        </button>
        <button className='btn' onClick={() => select('object mới cùng nội dung', { ids: get().ids, filter: { status: 'active' } })}>
          Object mới cùng nội dung
        </button>
        <button
          className='btn'
          onClick={() => {
            get().ids.push(get().ids.length + 1);
            select('sửa mảng tại chỗ', { ids: get().ids, filter: get().filter });
          }}
        >
          Sửa mảng tại chỗ
        </button>
        <button className='btn' onClick={() => select("ids = ['1']", { ids: ['1'], filter: null })}>
          {"['1']"}
        </button>
        <button className='btn' onClick={() => select('ids = [1]', { ids: [1], filter: null })}>
          [1]
        </button>
        <button className='btn' onClick={() => select('ids = [NaN]', { ids: [NaN], filter: null })}>
          [NaN]
        </button>
      </div>
      <div className='toolbar'>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => reset(!legacy, weak)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
        <button className='btn' onClick={() => reset(legacy, !weak)}>
          Kho: {weak ? 'WeakMap' : 'LRU 1000'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Lần tính lại' value={counts.compute} />
        <Stat label='Lần trúng cache' value={counts.hit} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
