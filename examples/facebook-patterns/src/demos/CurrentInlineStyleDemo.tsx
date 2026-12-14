import { useState } from 'react';
import {
  type EditorState,
  type Selection,
  caret,
  createState,
  currentStyle,
  fromText,
  insertText,
  isCollapsed,
  rangeState,
  select,
  splitBlock,
  toggleByMajority,
  toggleInlineStyle,
} from '../lib/currentInlineStyle';
import { Log, Stat, useLog } from './shared';

const initial = () =>
  createState(
    fromText([
      [
        ['Giá ', []],
        ['giảm 30%', ['BOLD']],
        [' hôm nay', []],
      ],
      [],
      [['Mua ngay', ['ITALIC']]],
    ]),
    caret(0, 12),
  );

const PLACES: Array<[string, Selection]> = [
  ['Con trỏ ngay sau chữ đậm', caret(0, 12)],
  ['Con trỏ đầu dòng một', caret(0, 0)],
  ['Con trỏ ở dòng trống', caret(1, 0)],
  ['Chọn "giảm 30% hôm" (đầu đậm)', { startBlock: 0, startOffset: 4, endBlock: 0, endOffset: 16 }],
  ['Chọn "Giá giảm" (đầu thường)', { startBlock: 0, startOffset: 0, endBlock: 0, endOffset: 8 }],
  ['Chọn từ dòng một tới dòng ba', { startBlock: 0, startOffset: 8, endBlock: 2, endOffset: 3 }],
];

function Doc({ state }: { state: EditorState }) {
  const s = state.selection;
  const inSel = (b: number, i: number) =>
    !isCollapsed(s) && (b > s.startBlock || (b === s.startBlock && i >= s.startOffset)) && (b < s.endBlock || (b === s.endBlock && i < s.endOffset));
  return (
    <div className='log' style={{ fontSize: 16 }}>
      {state.blocks.map((block, b) => (
        <div key={block.key} style={{ minHeight: '1.5em' }}>
          {block.chars.map((c, i) => (
            <span key={i}>
              {isCollapsed(s) && s.startBlock === b && s.startOffset === i && <span style={{ color: 'var(--accent)' }}>|</span>}
              <span
                style={{
                  fontWeight: c.styles.has('BOLD') ? 700 : 400,
                  fontStyle: c.styles.has('ITALIC') ? 'italic' : 'normal',
                  background: inSel(b, i) ? 'var(--surface-2)' : undefined,
                  outline: inSel(b, i) ? '1px solid var(--border)' : undefined,
                }}
              >
                {c.ch}
              </span>
            </span>
          ))}
          {isCollapsed(s) && s.startBlock === b && s.startOffset === block.chars.length && <span style={{ color: 'var(--accent)' }}>|</span>}
        </div>
      ))}
    </div>
  );
}

export default function CurrentInlineStyleDemo() {
  const { lines, add, clear } = useLog();
  const [state, setState] = useState<EditorState>(initial);
  const style = currentStyle(state);
  const collapsed = isCollapsed(state.selection);

  function apply(label: string, next: EditorState) {
    setState(next);
    const st = currentStyle(next);
    add(`${label}: nút B ${st.has('BOLD') ? 'sáng' : 'tắt'}, nút I ${st.has('ITALIC') ? 'sáng' : 'tắt'}${next.override ? ', đang có kiểu chờ' : ''}`, 'muted');
  }

  return (
    <div className='page'>
      <p className='hint'>
        Nút B sáng hay tắt tuỳ kiểu chữ "hiện tại": con trỏ lấy ký tự đứng trước nó, vùng chọn lấy ký tự đầu tiên. Bấm B khi chưa chọn gì thì chỉ đặt
        kiểu chờ cho chữ sắp gõ, kiểu chờ còn qua Enter nhưng mất khi con trỏ di chuyển. Nút cuối thêm trạng thái lẫn lộn mà Draft.js không có.
      </p>
      <div className='toolbar'>
        {PLACES.map(([label, sel]) => (
          <button key={label} className='btn' onClick={() => apply(label, select(state, sel))}>
            {label}
          </button>
        ))}
      </div>
      <Doc state={state} />
      <div className='toolbar'>
        <button className={`btn${style.has('BOLD') ? ' active' : ''}`} onClick={() => apply('Bấm B (Draft.js)', toggleInlineStyle(state, 'BOLD'))}>
          B
        </button>
        <button className={`btn${style.has('ITALIC') ? ' active' : ''}`} onClick={() => apply('Bấm I (Draft.js)', toggleInlineStyle(state, 'ITALIC'))}>
          I
        </button>
        <button className='btn' onClick={() => apply('Bấm B (xét cả vùng)', toggleByMajority(state, 'BOLD'))}>
          B, xét cả vùng
        </button>
        <button className='btn' disabled={!collapsed} onClick={() => apply('Gõ "mới"', insertText(state, 'mới'))}>
          Gõ "mới"
        </button>
        <button className='btn' disabled={!collapsed} onClick={() => apply('Enter', splitBlock(state))}>
          Enter
        </button>
        <button
          className='btn'
          onClick={() => {
            setState(initial());
            clear();
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Nút B theo Draft.js' value={style.has('BOLD') ? 'sáng' : 'tắt'} />
        <Stat label='B xét cả vùng' value={{ all: 'toàn bộ', some: 'lẫn lộn', none: 'không có' }[rangeState(state, 'BOLD')]} />
        <Stat label='Kiểu chờ' value={state.override ? [...state.override].join(', ') || '(bỏ hết)' : 'không có'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
