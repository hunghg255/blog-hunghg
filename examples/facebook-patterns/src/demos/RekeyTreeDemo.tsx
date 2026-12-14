import { useMemo, useState } from 'react';
import { checkLinks, createKeyGen, rekeyFlat, rekeyTree, sliceBlocks, type TreeBlock } from '../lib/rekeyTree';
import { Stat } from './shared';

function T(key: string, text: string, parent: string | null, children: string[], prev: string | null, next: string | null): TreeBlock {
  return { key, text, parent, children, prevSibling: prev, nextSibling: next };
}

/** tài liệu dạng cây: danh sách việc có việc con */
const DOC = new Map<string, TreeBlock>(
  [
    T('t1', 'Chuẩn bị đi Đà Lạt', null, ['t1a', 't1b'], null, 't2'),
    T('t1a', 'Đặt phòng', 't1', [], null, 't1b'),
    T('t1b', 'Mua vé xe', 't1', ['t1b1', 't1b2'], 't1a', null),
    T('t1b1', 'Chuyến 7 giờ sáng', 't1b', [], null, 't1b2'),
    T('t1b2', 'Chuyến về chủ nhật', 't1b', [], 't1b1', null),
    T('t2', 'Đồ mang theo', null, ['t2a'], 't1', 't3'),
    T('t2a', 'Áo ấm', 't2', [], null, null),
    T('t3', 'Ghi chú', null, [], 't2', null),
  ].map((b) => [b.key, b]),
);

function depth(map: Map<string, TreeBlock>, b: TreeBlock): number {
  let d = 0;
  let p = b.parent;
  while (p && map.get(p) && d < 10) {
    d++;
    p = map.get(p)!.parent;
  }
  return d;
}

function TreeView({ map, title }: { map: Map<string, TreeBlock>; title: string }) {
  const errs = checkLinks(map);
  return (
    <div className='card'>
      <b>{title}</b>
      {[...map.values()].map((b) => (
        <div key={b.key} style={{ paddingLeft: depth(map, b) * 18, fontFamily: 'monospace', fontSize: 12 }}>
          <span className='badge'>{b.key}</span> {b.text} <span className='muted'>cha={b.parent ?? '∅'} anh={b.prevSibling ?? '∅'} em={b.nextSibling ?? '∅'} con=[{b.children.join(',')}]</span>
        </div>
      ))}
      <div className={errs.length ? 'err' : 'ok'}>{errs.length ? `${errs.length} liên kết hỏng: ${errs.slice(0, 3).join('; ')}` : 'Mọi liên kết khớp hai chiều'}</div>
    </div>
  );
}

export default function RekeyTreeDemo() {
  const keys = [...DOC.keys()];
  const [from, setFrom] = useState('t1b');
  const [to, setTo] = useState('t2a');
  const [wrong, setWrong] = useState(false);
  const [flat, setFlat] = useState(false);
  const [seed, setSeed] = useState(0);

  const fragment = useMemo(() => sliceBlocks(DOC, from, to), [from, to]);
  const pasted = useMemo(() => {
    void seed;
    const gen = createKeyGen();
    if (flat) return rekeyFlat(fragment, gen);
    return rekeyTree(fragment, gen, { readWorking: wrong });
  }, [fragment, wrong, flat, seed]);

  const sameKey = [...pasted.keys()].filter((k) => DOC.has(k)).length;

  return (
    <div className='page'>
      <p className='hint'>
        Chọn một đoạn để "copy". Đoạn được cắt giữa cây nên có liên kết trỏ ra ngoài. Bản dán phải có khoá mới, các liên kết trỏ tới block trong đoạn phải đổi theo, liên kết ra ngoài bị cắt,
        và các block mất cha được nối thành chuỗi gốc. Bật "cách sai" để xem chuyện gì xảy ra khi đọc liên kết từ bản đang sửa.
      </p>
      <div className='toolbar'>
        <label>
          Từ{' '}
          <select value={from} onChange={(e) => setFrom(e.target.value)}>
            {keys.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          tới{' '}
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {keys.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={wrong} onChange={(e) => setWrong(e.target.checked)} /> Cách sai: đọc liên kết từ bản đang sửa
        </label>
        <label className='switch'>
          <input type='checkbox' checked={flat} onChange={(e) => setFlat(e.target.checked)} /> Chỉ đổi khoá (như danh sách phẳng)
        </label>
        <button className='btn primary' onClick={() => setSeed((s) => s + 1)}>
          Dán lại (khoá mới)
        </button>
      </div>
      <div className='stats'>
        <Stat label='Block trong đoạn' value={fragment.size} />
        <Stat label='Khoá trùng tài liệu' value={sameKey} />
        <Stat label='Liên kết hỏng sau khi dán' value={checkLinks(pasted).length} />
      </div>
      <div className='split'>
        <TreeView map={fragment} title='Đoạn copy (khoá cũ, còn trỏ ra ngoài)' />
        <TreeView map={pasted} title='Bản dán (khoá mới)' />
      </div>
      <TreeView map={DOC} title='Tài liệu gốc' />
    </div>
  );
}
