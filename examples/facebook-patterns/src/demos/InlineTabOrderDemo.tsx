import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { attachInlineTabOrder, type Placement } from '../lib/inlineTabOrder';
import './InlineTabOrderDemo.css';

const MENU = ['Sao chép link', 'Lưu bài viết', 'Báo cáo'];

export default function InlineTabOrderDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [fix, setFix] = useState(true);
  const [placement, setPlacement] = useState<Placement>('after');
  const [trail, setTrail] = useState<string[]>([]);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  // Ghi lại thứ tự focus để người đọc thấy Tab đi đâu.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onFocus = (e: FocusEvent) => {
      const label = (e.target as HTMLElement).dataset?.label;
      if (label) setTrail((t) => [...t, label].slice(-12));
    };
    root.addEventListener('focusin', onFocus);
    return () => root.removeEventListener('focusin', onFocus);
  }, []);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !rootRef.current) return;
    const t = triggerRef.current.getBoundingClientRect();
    const r = rootRef.current.getBoundingClientRect();
    setPos({ top: t.bottom - r.top + 6, left: t.left - r.left });
  }, [open]);

  useEffect(() => {
    if (!open || !fix || !triggerRef.current || !layerRef.current || !rootRef.current) return;
    return attachInlineTabOrder({ trigger: triggerRef.current, layer: layerRef.current, placement, scope: rootRef.current });
  }, [open, fix, placement, portalHost]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const layer = (
    <div ref={layerRef} className='ito-layer' role='region' aria-label='Tuỳ chọn bài viết' style={pos}>
      {MENU.map((m) => (
        <button key={m} className='btn' data-label={m} onClick={() => setOpen(false)}>
          {m}
        </button>
      ))}
    </div>
  );

  return (
    <div ref={rootRef} className='page ito-demo'>
      <h1>Popover gắn cuối trang mà vẫn đúng thứ tự Tab</h1>
      <p className='hint'>
        Bấm vào "Nút A" rồi nhấn Tab liên tục (Shift+Tab để lùi). Menu được render bằng portal ở cuối trang, nên nếu không sửa, Tab từ nút mở sẽ nhảy sang
        "Nút B" và chỉ tới menu sau khi đi hết trang.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={fix} onChange={(e) => setFix(e.target.checked)} /> sửa thứ tự Tab
        </label>
        <label>
          menu đứng{' '}
          <select value={placement} onChange={(e) => setPlacement(e.target.value as Placement)} disabled={!fix}>
            <option value='after'>ngay sau nút mở</option>
            <option value='before'>ngay trước nút mở (như Facebook)</option>
          </select>
        </label>
        <button className='btn' onClick={() => setTrail([])}>
          Xoá vết focus
        </button>
      </div>

      <div className='ito-row'>
        <button className='btn' data-label='Nút A'>
          Nút A
        </button>
        <button
          ref={triggerRef}
          className='btn primary'
          data-label='Mở menu'
          aria-expanded={open}
          aria-haspopup='true'
          onClick={() => setOpen((o) => !o)}
        >
          Mở menu ▾
        </button>
        <button className='btn' data-label='Nút B'>
          Nút B
        </button>
        <a href='#/inline-tab-order' data-label='Link C' onClick={(e) => e.preventDefault()}>
          Link C
        </a>
      </div>

      <div className='ito-filler'>
        Phần còn lại của trang…
        <button className='btn' data-label='Nút cuối trang'>
          Nút cuối trang
        </button>
      </div>

      <div className='ito-trail' aria-live='polite'>
        {trail.length === 0 ? <span className='muted'>Chưa có bước Tab nào.</span> : trail.map((t, i) => <span key={i}>{t}</span>)}
      </div>

      {/* Chỗ portal: phần tử cuối cùng của trang, như <body> cuối cùng của Facebook. */}
      <div ref={setPortalHost} className='ito-portal' />
      {open && portalHost && createPortal(layer, portalHost)}
    </div>
  );
}
