import { useRef, useState } from 'react';
import { anonymizeDom, applySelection, planLeaf, selectionDirection, type Leaf, type ModelSelection, type Op, type Problem } from '../lib/directionalSelection';
import { Stat } from './shared';

const PARTS = ['Xin chào ', 'Facebook', ' và Draft.js'];
const LEAVES: Leaf[] = (() => {
  let at = 0;
  return PARTS.map((t) => {
    const leaf = { blockKey: 'b1', start: at, end: at + t.length };
    at += t.length;
    return leaf;
  });
})();
const TOTAL = LEAVES[LEAVES.length - 1].end;

const opText = (o: Op) => (o.op === 'removeAll' ? 'removeAllRanges()' : o.op === 'extendToSaved' ? `nhớ focus cũ, collapse(${o.offset}), extend(focus cũ)` : `${o.op}(${o.at}, ${o.offset})`);

export default function DirectionalSelectionDemo() {
  const [anchor, setAnchor] = useState(14);
  const [focus, setFocus] = useState(3);
  const [noExtend, setNoExtend] = useState(false);
  const [dir, setDir] = useState('—');
  const [problem, setProblem] = useState<Problem | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const sel: ModelSelection = { anchorKey: 'b1', anchorOffset: anchor, focusKey: 'b1', focusOffset: focus, isBackward: anchor > focus };
  const nodes = () => Array.from(box.current?.querySelectorAll('span') ?? []).map((s) => s.firstChild as Text);

  const apply = (broken = false) => {
    const s = window.getSelection();
    if (!s || !box.current) return;
    box.current.focus();
    const leaves = LEAVES.map((leaf, i) => ({ leaf: broken && i === 2 ? { ...leaf, end: leaf.end + 40 } : leaf, node: nodes()[i] }));
    const model = broken ? { ...sel, anchorOffset: LEAVES[2].start + 30, isBackward: true, focusOffset: 2 } : sel;
    let p: Problem | null = null;
    applySelection(s, model, leaves, document, { supportsExtend: !noExtend, report: (x) => (p = x) });
    setProblem(p);
    setDir(selectionDirection(s));
  };

  return (
    <div className='page'>
      <p className='hint'>
        Đoạn văn dưới đây có ba lá (ba span). Chọn vị trí anchor (chỗ bắt đầu kéo) và focus (chỗ thả chuột). Anchor lớn hơn focus là chọn ngược. Bấm "Áp vùng chọn" rồi gõ Shift+mũi tên để
        thấy vùng chọn mở rộng về phía focus.
      </p>
      <div ref={box} className='card' contentEditable suppressContentEditableWarning style={{ fontSize: 20, outline: 'none' }}>
        {PARTS.map((t, i) => (
          <span key={i} style={{ borderBottom: '2px solid', borderColor: ['#7dd3fc', '#fcd34d', '#34d399'][i] }}>
            {t}
          </span>
        ))}
      </div>
      <div className='toolbar'>
        <label>
          Anchor {anchor}
          <input type='range' min={0} max={TOTAL} value={anchor} onChange={(e) => setAnchor(Number(e.target.value))} />
        </label>
        <label>
          Focus {focus}
          <input type='range' min={0} max={TOTAL} value={focus} onChange={(e) => setFocus(Number(e.target.value))} />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={noExtend} onChange={(e) => setNoExtend(e.target.checked)} /> Giả trình duyệt không có extend
        </label>
        <button className='btn primary' onMouseDown={(e) => e.preventDefault()} onClick={() => apply()}>
          Áp vùng chọn
        </button>
        <button className='btn' onMouseDown={(e) => e.preventDefault()} onClick={() => apply(true)}>
          Thử offset quá dài
        </button>
      </div>
      <div className='stats'>
        <Stat label='Mô hình' value={sel.isBackward ? 'ngược' : anchor === focus ? 'thu gọn' : 'xuôi'} />
        <Stat label='Trình duyệt thấy' value={dir} />
      </div>
      <div className='log'>
        {LEAVES.map((leaf, i) => {
          const ops = planLeaf(sel, leaf, !noExtend);
          return (
            <div key={i} className={ops.length ? undefined : 'muted'}>
              Lá {i + 1} [{leaf.start}, {leaf.end}): {ops.length ? ops.map(opText).join(' → ') : 'không làm gì'}
            </div>
          );
        })}
      </div>
      {problem && (
        <div className='card'>
          <b className='warn'>
            {problem.kind === 'offset-out-of-range' ? `Offset ${problem.offset} vượt độ dài nút ${problem.length}` : 'extend() ném lỗi'}
          </b>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{problem.anonymizedDom}</pre>
        </div>
      )}
      <p className='muted'>DOM ẩn danh của ô soạn: {box.current ? anonymizeDom(box.current) : ''}</p>
    </div>
  );
}
