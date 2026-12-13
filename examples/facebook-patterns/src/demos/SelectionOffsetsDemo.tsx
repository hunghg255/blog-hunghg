import { useEffect, useRef, useState } from 'react';
import { domSelectionWriter, getOffsets, readDomSelection, setOffsets, type MiniNode, type Offsets, type SelectionWriter } from '../lib/selectionOffsets';
import { Log, Stat, useLog } from './shared';

const HTML = 'Chào <b>bạn <i>Lan</i></b>, hẹn <span><span>thứ Bảy</span></span> nhé.<br>Dòng hai sau thẻ br.';

export default function SelectionOffsetsDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const [offs, setOffs] = useState<Offsets | null>(null);
  const [nodeInfo, setNodeInfo] = useState('');
  const [start, setStart] = useState(5);
  const [end, setEnd] = useState(12);
  const [noExtend, setNoExtend] = useState(false);
  const { lines, add } = useLog(30);

  useEffect(() => {
    const el = ref.current!;
    el.innerHTML = HTML;
    const onChange = () => {
      const sel = readDomSelection();
      const anchor = sel?.anchorNode as Node | null | undefined;
      const focus = sel?.focusNode as Node | null | undefined;
      if (!sel || !anchor || !focus || !el.contains(anchor) || !el.contains(focus)) return;
      setOffs(getOffsets(el as unknown as MiniNode, sel));
      const name = (n: Node | null) => (n == null ? '-' : n.nodeType === 3 ? `#text "${(n.nodeValue ?? '').slice(0, 12)}"` : `<${(n as Element).tagName.toLowerCase()}>`);
      setNodeInfo(`anchor: ${name(anchor)} @${sel.anchorOffset} · focus: ${name(focus)} @${sel.focusOffset}`);
    };
    document.addEventListener('selectionchange', onChange);
    return () => document.removeEventListener('selectionchange', onChange);
  }, []);

  const writer = (): SelectionWriter => {
    const w = domSelectionWriter();
    return noExtend ? { removeAllRanges: w.removeAllRanges, addRange: w.addRange } : w;
  };

  const apply = () => {
    const el = ref.current!;
    el.focus();
    const r = setOffsets(el as unknown as MiniNode, { start, end }, writer());
    add(`setOffsets(${start}, ${end}) → ${r === 'backward' ? 'vùng chọn ngược (addRange + extend)' : r === 'flipped' ? 'không có extend: đổi thành vùng chọn xuôi' : r === 'missing' ? 'không tìm thấy điểm' : 'vùng chọn xuôi'}`, r === 'missing' ? 'err' : r === 'flipped' ? 'warn' : 'ok');
  };

  const rewrite = (keep: boolean) => {
    const el = ref.current!;
    const sel = readDomSelection();
    const before = sel ? getOffsets(el as unknown as MiniNode, sel) : null;
    // giống ô nhập của Comet: ghi lại toàn bộ chữ, mọi nút cũ biến mất
    el.textContent = (el.textContent ?? '').toUpperCase() === el.textContent ? (el.textContent ?? '').toLowerCase() : (el.textContent ?? '').toUpperCase();
    el.focus();
    if (keep && before) {
      setOffsets(el as unknown as MiniNode, before, writer());
      add(`Ghi lại chữ, đặt lại vùng chọn ${before.start}–${before.end}`, 'ok');
    } else add('Ghi lại chữ, không giữ vùng chọn: con trỏ nhảy về đầu', 'warn');
  };

  const text = ref.current?.textContent ?? '';
  return (
    <div className='page'>
      <p className='hint'>
        Bôi đen hoặc đặt con trỏ trong ô dưới. Trình duyệt báo vùng chọn bằng nút + offset trong nút; hàm đọc đổi nó thành "ký tự thứ mấy" tính trên cả ô. Thẻ <code>br</code> không có chữ nên
        không được đếm.
      </p>
      <div ref={ref} className='card' contentEditable suppressContentEditableWarning spellCheck={false} style={{ fontSize: 18, lineHeight: 1.8, outline: 'none' }} />
      <div className='stats'>
        <Stat label='start (anchor)' value={offs ? offs.start : '-'} />
        <Stat label='end (focus)' value={offs ? offs.end : '-'} />
        <Stat label='Hướng' value={!offs ? '-' : offs.isCollapsed ? 'con trỏ' : offs.start > offs.end ? 'ngược' : 'xuôi'} />
        <Stat label='Độ dài chữ' value={text.length} />
      </div>
      <div className='log muted'>{nodeInfo || 'Chưa chọn gì trong ô.'}</div>
      <div className='toolbar'>
        <label>
          start <input type='number' value={start} min={0} onChange={(e) => setStart(Number(e.target.value))} style={{ width: 60 }} />
        </label>
        <label>
          end <input type='number' value={end} min={0} onChange={(e) => setEnd(Number(e.target.value))} style={{ width: 60 }} />
        </label>
        <button className='btn primary' onMouseDown={(e) => e.preventDefault()} onClick={apply}>
          Đặt vùng chọn
        </button>
        <label className='switch'>
          <input type='checkbox' checked={noExtend} onChange={(e) => setNoExtend(e.target.checked)} /> Giả lập trình duyệt không có extend
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn' onMouseDown={(e) => e.preventDefault()} onClick={() => rewrite(true)}>
          Đổi hoa/thường, giữ vùng chọn
        </button>
        <button className='btn' onMouseDown={(e) => e.preventDefault()} onClick={() => rewrite(false)}>
          Đổi hoa/thường, không giữ
        </button>
        <button
          className='btn'
          onClick={() => {
            ref.current!.innerHTML = HTML;
            add('Đặt lại nội dung', 'muted');
          }}
        >
          Đặt lại
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
