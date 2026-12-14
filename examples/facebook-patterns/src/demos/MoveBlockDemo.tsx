import { useState } from 'react';
import { buildTree, checkTree, moveBlock, type BlockTree, type InsertionMode } from '../lib/moveBlock';
import { Stat, useLog, Log } from './shared';

const INITIAL: [string, number][] = [
  ['Mua sắm', 0],
  ['Sữa', 1],
  ['Trứng', 1],
  ['Bánh mì', 1],
  ['Cà phê', 1],
  ['Việc nhà', 0],
  ['Giặt đồ', 1],
  ['Lau nhà', 1],
];

const MOVES: { label: string; moved: string; target: string; mode: InsertionMode }[] = [
  { label: 'Cà phê lên trước Bánh mì', moved: 'Cà phê', target: 'Bánh mì', mode: 'before' },
  { label: 'Sữa xuống sau Bánh mì', moved: 'Sữa', target: 'Bánh mì', mode: 'after' },
  { label: 'Lau nhà lên trước Giặt đồ', moved: 'Lau nhà', target: 'Giặt đồ', mode: 'before' },
  { label: 'Giặt đồ xuống sau Mua sắm (nhóm có con)', moved: 'Giặt đồ', target: 'Mua sắm', mode: 'after' },
];

function depthOf(tree: BlockTree, key: string): number {
  const byKey = new Map(tree.map((b) => [b.key, b]));
  let d = 0;
  for (let p = byKey.get(key)?.parent; p; p = byKey.get(p)?.parent) d++;
  return d;
}

export default function MoveBlockDemo() {
  const [tree, setTree] = useState<BlockTree>(() => buildTree(INITIAL));
  const [legacy, setLegacy] = useState(false);
  const { lines, add, clear } = useLog(10);
  const issues = checkTree(tree);

  const run = (m: (typeof MOVES)[number]) => {
    try {
      const next = moveBlock(tree, m.moved, m.target, m.mode, { legacy });
      setTree(next);
      const n = checkTree(next).length;
      add(`${m.label}: ${n === 0 ? 'cây vẫn khớp' : `${n} chỗ lệch`}`, n === 0 ? 'ok' : 'err');
    } catch (e) {
      add(`${m.label}: ${(e as Error).message}`, 'warn');
    }
  };

  return (
    <div className='page'>
      <p className='hint'>
        Danh sách việc dạng cây trong một trình soạn thảo kiểu Draft.js. Mỗi nút kéo một dòng (cùng các dòng con) lên trước
        hoặc xuống sau dòng khác. Cột trái là thứ tự hiển thị, cột phải là cây dựng lại từ danh sách con của từng dòng.
      </p>
      <div className='toolbar'>
        {MOVES.map((m) => (
          <button key={m.label} className='btn' onClick={() => run(m)}>
            {m.label}
          </button>
        ))}
        <button
          className='btn'
          onClick={() => {
            setTree(buildTree(INITIAL));
            clear();
          }}
        >
          Đặt lại
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div className='log'>
          <b>Thứ tự hiển thị</b>
          {tree.map((b) => (
            <div key={b.key} style={{ paddingLeft: depthOf(tree, b.key) * 18 }}>
              • {b.text}
            </div>
          ))}
        </div>
        <div className='log'>
          <b>Theo danh sách con</b>
          {tree
            .filter((b) => b.parent === null)
            .map((b) => (
              <div key={b.key}>
                • {b.text}
                {b.children.map((c) => (
                  <div key={c} style={{ paddingLeft: 18 }}>
                    • {c}
                  </div>
                ))}
              </div>
            ))}
        </div>
      </div>
      <div className='stats'>
        <Stat label='Chỗ lệch trong cây' value={issues.length} />
      </div>
      <div className='log'>
        {issues.map((x, i) => (
          <div key={i} className='err'>
            {x.key}: {x.problem}
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
