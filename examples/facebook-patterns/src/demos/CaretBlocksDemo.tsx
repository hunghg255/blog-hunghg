import { useRef, useState } from 'react';
import { blocksFromText, legacyBlocksFromText, legacySelection, offsetOf, toBlockSelection } from '../lib/caretBlocks';
import type { Block, BlockSelection } from '../lib/caretBlocks';
import { Log, Stat, useLog } from './shared';

const START = 'Chào cả nhà\nHôm nay đi đâu?\nGửi lúc 9 giờ';

/** Hiện chuỗi với vùng chọn trong «», con trỏ là │. */
function mark(blocks: readonly Block[], sel: BlockSelection | null): string {
  const text = blocks.map((b) => b.text).join('\n');
  if (!sel) return '│' + text;
  const a = offsetOf(blocks, sel.anchor);
  const f = offsetOf(blocks, sel.focus);
  const [s, e] = a <= f ? [a, f] : [f, a];
  if (s === e) return text.slice(0, s) + '│' + text.slice(s);
  return text.slice(0, s) + '«' + text.slice(s, e) + '»' + text.slice(e);
}

const show = (s: string) => s.replace(/\n/g, '⏎\n');

export default function CaretBlocksDemo() {
  const { lines, add, clear } = useLog();
  const area = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(START);
  const [result, setResult] = useState<{ flat: string; legacy: string; fresh: string; drift: number | null } | null>(null);
  const [switches, setSwitches] = useState(0);

  function convert() {
    const el = area.current;
    if (!el) return;
    const backward = el.selectionDirection === 'backward';
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const flat = { anchor: backward ? end : start, focus: backward ? start : end };
    const value = el.value;
    const oldBlocks = legacyBlocksFromText(value);
    const old = legacySelection(oldBlocks, { start: flat.anchor, end: flat.focus });
    const newBlocks = blocksFromText(value);
    const fresh = toBlockSelection(newBlocks, flat);
    const drift = old ? offsetOf(oldBlocks, old.focus) - flat.focus : null;
    setResult({ flat: mark(newBlocks, fresh), legacy: mark(oldBlocks, old), fresh: mark(newBlocks, fresh), drift });
    setSwitches((n) => n + 1);
    add(`Chuyển chế độ với vùng chọn ${flat.anchor} → ${flat.focus}${backward ? ' (chọn ngược)' : ''}`, 'muted');
    if (!old) add('Bản gốc: không tìm được điểm, vùng chọn bị bỏ, con trỏ về đầu khối đầu tiên', 'err');
    else if (drift) add(`Bản gốc: con trỏ lệch ${drift} ký tự (bằng số dòng phía trước)`, 'warn');
    else add('Bản gốc: khớp (con trỏ ở dòng đầu)', 'ok');
    if (oldBlocks.length !== newBlocks.length) add(`Bản gốc tách ${oldBlocks.length} khối, bản mới ${newBlocks.length} khối (dòng trống cuối bị gộp)`, 'warn');
  }

  function preset(kind: 'end' | 'line2' | 'blank') {
    const el = area.current;
    if (!el) return;
    let value = text;
    if (kind === 'blank') {
      value = 'Danh sách mua:\n- trứng\n\n';
      setText(value);
    }
    requestAnimationFrame(() => {
      el.focus();
      if (kind === 'end' || kind === 'blank') el.setSelectionRange(value.length, value.length);
      else {
        const at = value.indexOf('\n') + 1;
        el.setSelectionRange(at, at);
      }
      convert();
    });
  }

  return (
    <div className='page'>
      <p className='hint'>
        Ô bên dưới là ô nhập chữ thường. Đặt con trỏ (hoặc bôi đen một đoạn) ở dòng thứ hai hay thứ ba, rồi bấm "Chuyển sang trình soạn thảo".
        Hai dòng kết quả cho thấy bản gốc và bản mới đặt con trỏ vào đâu trong trình soạn thảo dạng khối; │ là con trỏ, « » là vùng chọn, ⏎ là
        chỗ xuống dòng.
      </p>
      <textarea
        ref={area}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        style={{ width: '100%', fontFamily: 'inherit', fontSize: 14, boxSizing: 'border-box' }}
        aria-label='Ô nhập chữ thường'
      />
      <div className='toolbar'>
        <button className='btn' onClick={convert}>
          Chuyển sang trình soạn thảo
        </button>
        <button className='btn' onClick={() => preset('end')}>
          Con trỏ ở cuối rồi chuyển
        </button>
        <button className='btn' onClick={() => preset('line2')}>
          Con trỏ đầu dòng 2 rồi chuyển
        </button>
        <button className='btn' onClick={() => preset('blank')}>
          Dòng trống ở cuối
        </button>
        <button className='btn' onClick={() => (clear(), setResult(null), setSwitches(0), setText(START))}>
          Đặt lại
        </button>
      </div>
      {result ? (
        <div className='log' style={{ whiteSpace: 'pre-wrap' }}>
          <div className='muted'>Ô nhập thường:{'\n'}{show(result.flat)}</div>
          <div className={result.drift === 0 ? 'ok' : 'err'}>Bản gốc:{'\n'}{show(result.legacy)}</div>
          <div className='ok'>Bản mới:{'\n'}{show(result.fresh)}</div>
        </div>
      ) : null}
      <div className='stats'>
        <Stat label='Lần chuyển' value={switches} />
        <Stat label='Bản gốc lệch (ký tự)' value={result ? (result.drift === null ? 'mất vùng chọn' : result.drift) : '-'} />
        <Stat label='Số dòng' value={text.split('\n').length} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
