import { useState } from 'react';
import { checkTree, fromNested, walk, type BlockMap } from '../lib/treeInvariants';
import { Stat } from './shared';

const make = () =>
  fromNested([
    { key: 'h1', text: 'Kế hoạch tuần' },
    {
      key: 'ds',
      children: [
        { key: 'm1', text: 'Viết bài' },
        { key: 'm2', children: [{ key: 'm2a', text: 'Vẽ hình' }, { key: 'm2b', text: 'Quay demo' }] },
        { key: 'm3', text: 'Đăng' },
      ],
    },
    { key: 'p', text: 'Ghi chú cuối' },
  ]);

const BREAKS: [string, (m: BlockMap) => void][] = [
  ['Bỏ con trỏ cha → con', (m) => (m.get('ds')!.children = ['m1', 'm3'])],
  ['Bỏ con trỏ em → anh', (m) => (m.get('m3')!.prev = null)],
  ['Khối có con mà có chữ', (m) => (m.get('m2')!.text = 'Chuẩn bị')],
  ['Thêm khối lạc', (m) => m.set('x', { key: 'x', text: 'lạc', parent: null, children: [], prev: null, next: null })],
  ['Vòng anh em', (m) => (m.get('m2b')!.next = 'm2a')],
];

export default function TreeInvariantsDemo() {
  const [map, setMap] = useState<BlockMap>(make);
  const [last, setLast] = useState('cây gốc');
  const result = checkTree(map);
  const { order, error } = walk(map);
  const depth = (k: string) => {
    let d = 0;
    for (let b = map.get(k); b?.parent; b = map.get(b.parent)) d++;
    return d;
  };
  return (
    <div className='page'>
      <p className='hint'>Cây khối lưu phẳng, mỗi khối giữ cha, danh sách con, anh và em. Làm hỏng một con trỏ rồi xem bộ kiểm tra bắt lỗi gì.</p>
      <div className='toolbar'>
        {BREAKS.map(([label, fn]) => (
          <button
            key={label}
            className='btn'
            onClick={() => {
              const m = make();
              fn(m);
              setMap(m);
              setLast(label);
            }}
          >
            {label}
          </button>
        ))}
        <button className='btn' onClick={() => (setMap(make()), setLast('cây gốc'))}>
          Sửa lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Số khối' value={map.size} />
        <Stat label='Đi được' value={order.length} />
        <Stat label='Kết quả' value={result ? 'hỏng' : 'hợp lệ'} />
      </div>
      <div className='card'>
        <div>
          <b>Vừa làm:</b> {last}
        </div>
        <div style={{ color: result ? 'var(--err, #f87171)' : 'var(--ok, #34d399)' }}>{result ?? 'Mọi con trỏ khớp và cây nối liền'}</div>
        {error && <div>Đi theo thứ tự tài liệu dừng vì: {error}</div>}
      </div>
      <div className='card' style={{ fontFamily: 'monospace', fontSize: 13 }}>
        {[...map.values()].map((b) => (
          <div key={b.key} style={{ paddingLeft: depth(b.key) * 18, opacity: order.includes(b.key) ? 1 : 0.45 }}>
            {b.key} {b.text && `“${b.text}”`} <span style={{ opacity: 0.6 }}>(anh {b.prev ?? '∅'}, em {b.next ?? '∅'})</span>
          </div>
        ))}
      </div>
    </div>
  );
}
