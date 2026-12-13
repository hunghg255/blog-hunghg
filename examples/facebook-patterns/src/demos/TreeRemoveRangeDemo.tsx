import { useState } from 'react';
import { buildTree, checkTree, printTree, removeRange, removeRangeLikeDraft, type BlockMap, type Node, type Range } from '../lib/treeRemoveRange';
import { Stat } from './shared';

interface Scenario {
  name: string;
  tree: Node[];
  range: Range;
  note: string;
}

const SCENARIOS: Scenario[] = [
  {
    name: 'Chọn từ giữa đoạn đầu tới giữa mục con',
    tree: [{ key: 'A', text: 'Xin chào' }, { key: 'L', children: [{ key: 'L1', text: 'mục một' }, { key: 'L2', text: 'mục hai' }] }, { key: 'C', text: 'kết' }],
    range: { startKey: 'A', startOffset: 3, endKey: 'L1', endOffset: 4 },
    note: 'Khối danh sách L được giữ vì L2 vẫn còn bên trong; chỉ L1 bị xoá và chữ của nó nối vào A.',
  },
  {
    name: 'Backspace ở đầu mục con đầu tiên (gốc)',
    tree: [{ key: 'A', text: 'đoạn trên' }, { key: 'L', children: [{ key: 'L1', text: 'mục một' }, { key: 'L2', text: 'mục hai' }] }, { key: 'C', text: 'đoạn dưới' }],
    range: { startKey: 'L', startOffset: 0, endKey: 'L1', endOffset: 0 },
    note: 'Khối L bị xoá, L1 và L2 lên một bậc. Bản Draft.js gán anh trước của C thành A, trong khi em của L2 lại là C.',
  },
  {
    name: 'Backspace ở đầu mục con, khối cha có anh trước',
    tree: [{ key: 'X', children: [{ key: 'A', text: 'mục a' }, { key: 'L', children: [{ key: 'L1', text: 'con một' }, { key: 'L2', text: 'con hai' }] }, { key: 'C', text: 'mục c' }] }],
    range: { startKey: 'L', startOffset: 0, endKey: 'L1', endOffset: 0 },
    note: 'Bản Draft.js nối danh sách con của X từ bản trước khi sửa, nên X vẫn liệt kê L đã xoá và đưa L1, L2 xuống cuối.',
  },
  {
    name: 'Backspace ở đầu mục con, khối cha là con đầu',
    tree: [{ key: 'X', children: [{ key: 'L', children: [{ key: 'L1', text: 'con một' }, { key: 'L2', text: 'con hai' }] }, { key: 'C', text: 'mục c' }] }],
    range: { startKey: 'L', startOffset: 0, endKey: 'L1', endOffset: 0 },
    note: 'L không có anh trước, nên bản Draft.js lấy cha mới là null: L1, L2 thành khối gốc dù vẫn nằm giữa các con của X.',
  },
  {
    name: 'Chọn tới giữa một mục có mục con',
    tree: [{ key: 'A', text: 'Xin chào' }, { key: 'L', children: [{ key: 'L1', text: 'mục một', children: [{ key: 'Q', text: 'mục con' }] }, { key: 'L2', text: 'mục hai' }] }],
    range: { startKey: 'A', startOffset: 3, endKey: 'L1', endOffset: 4 },
    note: 'Bản Draft.js ghi L1 vào danh sách giữ lại nhưng vẫn xoá nó, nên Q trỏ về cha không còn. Bản sửa gắn Q lên L.',
  },
];

function Pointers({ m }: { m: BlockMap }) {
  return (
    <table style={{ width: '100%', fontSize: 12 }}>
      <thead>
        <tr>
          <th style={{ textAlign: 'left' }}>Khối</th>
          <th style={{ textAlign: 'left' }}>Cha</th>
          <th style={{ textAlign: 'left' }}>Con</th>
          <th style={{ textAlign: 'left' }}>Anh</th>
          <th style={{ textAlign: 'left' }}>Em</th>
        </tr>
      </thead>
      <tbody>
        {[...m.values()].map((b) => (
          <tr key={b.key}>
            <td>
              <b>{b.key}</b> {b.text && <span className='muted'>"{b.text}"</span>}
            </td>
            <td>{b.parent ?? '–'}</td>
            <td>{b.children.join(', ') || '–'}</td>
            <td>{b.prevSibling ?? '–'}</td>
            <td>{b.nextSibling ?? '–'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function TreeRemoveRangeDemo() {
  const [i, setI] = useState(1);
  const [fixed, setFixed] = useState(false);
  const s = SCENARIOS[i];
  const before = buildTree(s.tree);
  const res = (fixed ? removeRange : removeRangeLikeDraft)(before, s.range);
  const issues = checkTree(res.blocks);

  return (
    <div className='page'>
      <p className='hint'>
        Mỗi khối biết cha, danh sách con, anh trước và em sau. Xoá một vùng chọn làm mất vài khối ở giữa, và mọi con trỏ trỏ vào chúng phải được nối lại. Chọn một tình huống, rồi so
        bản chuyển từ Draft.js với bản sửa (dựng lại liên kết từ danh sách con).
      </p>
      <div className='toolbar'>
        {SCENARIOS.map((sc, k) => (
          <button key={sc.name} className={k === i ? 'btn primary' : 'btn'} onClick={() => setI(k)}>
            {sc.name}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={fixed} onChange={(e) => setFixed(e.target.checked)} /> Dùng bản sửa
        </label>
      </div>
      <div className='stats'>
        <Stat label='Khối trước' value={before.size} />
        <Stat label='Khối sau' value={res.blocks.size} />
        <Stat label='Con trỏ hỏng' value={issues.length} />
        <Stat label='Con trỏ soạn thảo' value={`${res.caret.key}:${res.caret.offset}${res.blocks.has(res.caret.key) ? '' : ' (khối đã xoá)'}`} />
      </div>
      <p className='muted'>
        Vùng chọn: {s.range.startKey}:{s.range.startOffset} → {s.range.endKey}:{s.range.endOffset}. {s.note}
      </p>
      <div className='split'>
        <div className='card'>
          <b>Trước</b>
          <pre style={{ margin: 0 }}>{printTree(before).join('\n')}</pre>
        </div>
        <div className='card'>
          <b>Sau ({fixed ? 'bản sửa' : 'bản Draft.js'})</b>
          <pre style={{ margin: 0 }}>{printTree(res.blocks).join('\n')}</pre>
        </div>
      </div>
      <div className='card'>
        <Pointers m={res.blocks} />
      </div>
      {issues.length > 0 ? (
        <div className='card'>
          {issues.map((x) => (
            <div key={x} className='err'>
              {x}
            </div>
          ))}
        </div>
      ) : (
        <p className='ok'>Mọi con trỏ cha/con/anh/em đều khớp.</p>
      )}
    </div>
  );
}
