import { useMemo, useRef, useState } from 'react';
import { backspace, deleteForward, insertText, makeBlock, removeRange, type Block, type EntityMap, type Mutability, type RemovalResult } from '../lib/entityRemoval';
import { Log, useLog } from './shared';
import './EntityRemovalDemo.css';

const INITIAL = makeBlock(['Cảm ơn ', ['Nguyễn Văn An', 'mention'], ' đã gửi ', ['bài viết này', 'link'], ' ', ['📍 Hồ Gươm', 'place'], ' nhé']);

const LABEL: Record<string, string> = { mention: 'nhắc tên', link: 'link', place: 'thẻ địa điểm' };

export default function EntityRemovalDemo() {
  const boxRef = useRef<HTMLDivElement>(null);
  const [block, setBlock] = useState<Block>(INITIAL);
  const [anchor, setAnchor] = useState(INITIAL.text.indexOf(' đã'));
  const [focus, setFocus] = useState(INITIAL.text.indexOf(' đã'));
  const [mut, setMut] = useState<Record<string, Mutability>>({ mention: 'SEGMENTED', link: 'MUTABLE', place: 'IMMUTABLE' });
  const { lines, add, clear } = useLog(30);
  const map: EntityMap = useMemo(
    () => ({
      mention: { type: 'MENTION', mutability: mut.mention },
      link: { type: 'LINK', mutability: mut.link },
      place: { type: 'PLACE', mutability: mut.place },
    }),
    [mut],
  );
  const start = Math.min(anchor, focus);
  const end = Math.max(anchor, focus);

  const apply = (r: RemovalResult, what: string) => {
    const removed = block.text.slice(r.removed.start, r.removed.end);
    setBlock(r.block);
    setAnchor(r.caret);
    setFocus(r.caret);
    if (removed) add(`${what}: xoá "${removed}" (${r.rule})`, r.rule === 'plain' || r.rule === 'MUTABLE' ? 'muted' : 'ok');
  };

  const onKey = (e: React.KeyboardEvent) => {
    const len = block.text.length;
    if (e.key === 'Backspace') {
      e.preventDefault();
      apply(start !== end ? removeRange(block, { start, end }, 'backward', map) : backspace(block, start, map), 'Backspace');
    } else if (e.key === 'Delete') {
      e.preventDefault();
      apply(start !== end ? removeRange(block, { start, end }, 'forward', map) : deleteForward(block, start, map), 'Delete');
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const d = e.key === 'ArrowLeft' ? -1 : 1;
      let next = Math.max(0, Math.min(len, focus + d));
      // Không đặt con trỏ giữa hai nửa của một emoji (cặp surrogate).
      if (next > 0 && next < len && /[\uDC00-\uDFFF]/.test(block.text[next])) next += d;
      setFocus(next);
      if (!e.shiftKey) setAnchor(next);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : len;
      setFocus(next);
      if (!e.shiftKey) setAnchor(next);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const r = insertText(block, { start, end }, e.key, map);
      setBlock(r.block);
      setAnchor(r.caret);
      setFocus(r.caret);
    }
  };

  // Gom ký tự liền nhau cùng thực thể thành một span; chèn con trỏ.
  const pieces: { text: string; key: string | null; from: number }[] = [];
  for (let i = 0; i < block.text.length; i++) {
    const key = block.entities[i];
    const last = pieces[pieces.length - 1];
    const cut = i === start || i === end;
    if (last && last.key === key && !cut) last.text += block.text[i];
    else pieces.push({ text: block.text[i], key, from: i });
  }

  const clickAt = (offset: number) => {
    setAnchor(offset);
    setFocus(offset);
    boxRef.current?.focus();
  };

  return (
    <div className='page erd-demo'>
      <h1>Xoá chữ khi trong ô có link, nhắc tên và thẻ</h1>
      <p className='hint'>
        Bấm vào ô, dùng ← → (Shift để chọn), Backspace và Delete. Tên được nhắc (SEGMENTED) mất từng từ một, thẻ địa điểm (IMMUTABLE) mất cả cục, link
        (MUTABLE) sửa như chữ thường. Chọn một vùng cắt ngang mép thẻ rồi xoá: thẻ còn chữ nhưng hết là thẻ. Gõ chữ ngay sau tên thì chữ đó không thành
        một phần của tên.
      </p>
      <div className='toolbar'>
        {(['mention', 'link', 'place'] as const).map((k) => (
          <label key={k}>
            {LABEL[k]}{' '}
            <select value={mut[k]} onChange={(e) => setMut((m) => ({ ...m, [k]: e.target.value as Mutability }))}>
              <option>MUTABLE</option>
              <option>IMMUTABLE</option>
              <option>SEGMENTED</option>
            </select>
          </label>
        ))}
        <button
          className='btn'
          onClick={() => {
            setBlock(INITIAL);
            setAnchor(INITIAL.text.length);
            setFocus(INITIAL.text.length);
            clear();
          }}
        >
          Đặt lại
        </button>
      </div>
      <div ref={boxRef} className='erd-box' tabIndex={0} role='textbox' aria-multiline='false' aria-label='Ô soạn thảo thử' onKeyDown={onKey}>
        {pieces.length === 0 && <span className='erd-caret' />}
        {pieces.map((p, i) => (
          <span key={i}>
            {p.from === focus && start === end && <span className='erd-caret' />}
            <span
              className={`${p.key ? `erd-ent erd-${p.key}` : ''}${p.from >= start && p.from < end ? ' erd-sel' : ''}`}
              onClick={(e) => {
                const rect = (e.target as HTMLElement).getBoundingClientRect();
                const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
                clickAt(p.from + Math.round(ratio * p.text.length));
              }}
            >
              {p.text}
            </span>
          </span>
        ))}
        {focus === block.text.length && start === end && <span className='erd-caret' />}
      </div>
      <p className='hint'>
        Con trỏ ở vị trí {focus}
        {start !== end ? `, đang chọn ${start} tới ${end}` : ''}.
      </p>
      <Log lines={lines} />
    </div>
  );
}
