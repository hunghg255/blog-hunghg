import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { buildSectionItems, collectLandmarks, createTypeahead, ensureSingleMain, nextIndex, type SectionItem } from '../lib/landmarkMenu';
import { Log, useLog } from './shared';
import './LandmarkMenuDemo.css';

const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

export default function LandmarkMenuDemo() {
  const { lines, add } = useLog(30);
  const pageRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SectionItem[]>([]);
  const [active, setActive] = useState(0);
  const [implicit, setImplicit] = useState(true);
  const [showAside, setShowAside] = useState(true);
  const [highlight, setHighlight] = useState<Element | null>(null);
  const itemsRef = useRef<SectionItem[]>([]);
  itemsRef.current = items;
  const typeahead = useMemo(() => createTypeahead(() => itemsRef.current.map((i) => i.label)), []);

  const scan = () => {
    const root = pageRef.current;
    if (!root) return [];
    const content = root.querySelector('#demo-content');
    if (content) ensureSingleMain(content);
    const found = buildSectionItems(collectLandmarks(root, implicit), {
      doc: document,
      isVisible: (el) => (el as HTMLElement).offsetWidth > 0 && (el as HTMLElement).offsetHeight > 0,
      isTabbable: (el) => el.matches(TABBABLE),
      firstTabbable: (el) => el.querySelector(TABBABLE),
      implicit,
    });
    return found;
  };

  const show = () => {
    triggerRef.current = document.activeElement as HTMLElement | null;
    // Quét lại mỗi lần mở: trang có thể đã đổi từ lần trước.
    const found = scan();
    setItems(found);
    setActive(0);
    setOpen(true);
    add(`Mở menu, tìm thấy ${found.length} vùng: ${found.map((f) => f.label).join(' · ')}`);
  };

  const hide = (returnFocus: boolean) => {
    setOpen(false);
    setHighlight(null);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [open, active]);

  const choose = (item: SectionItem) => {
    hide(false);
    const target = item.focusTarget as HTMLElement;
    if (!target.matches(TABBABLE)) target.setAttribute('tabindex', '-1');
    setTimeout(() => target.focus(), 0);
    add(`Nhảy tới "${item.label}", focus vào <${target.tagName.toLowerCase()}>`, 'ok');
  };

  const onMenuKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      hide(true);
      add('Esc: đóng menu, trả focus về chỗ cũ');
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => nextIndex(a, items.length, e.key === 'ArrowUp' ? 'left' : 'right'));
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (items[active]) choose(items[active]);
      return;
    }
    if (e.key === 'Tab') {
      hide(false);
      return;
    }
    const hit = typeahead.press(e.key, active);
    if (hit >= 0 && hit !== active) {
      setActive(hit);
      add(`Gõ "${typeahead.typed}": nhảy tới "${items[hit].label}"`, 'muted');
    }
  };

  useEffect(() => {
    if (!open) return setHighlight(null);
    setHighlight(items[active]?.section ?? null);
  }, [open, active, items]);

  useEffect(() => {
    const root = pageRef.current;
    root?.querySelectorAll('.lmd-hl').forEach((el) => el.classList.remove('lmd-hl'));
    highlight?.classList.add('lmd-hl');
  }, [highlight]);

  const onPageKey = (e: KeyboardEvent) => {
    if (e.altKey && (e.key === '/' || e.code === 'Slash')) {
      e.preventDefault();
      if (open) hide(true);
      else show();
    }
  };

  return (
    <div className='page lmd-demo' onKeyDown={onPageKey}>
      <p className='hint'>
        Bấm vào ô tìm kiếm trong trang mẫu rồi nhấn Alt + / (hoặc nút bên dưới). Trong menu: mũi tên lên xuống, gõ chữ cái đầu để nhảy, Enter để tới vùng, Esc để quay lại.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => (open ? hide(true) : show())}>
          {open ? 'Đóng menu' : 'Mở menu vùng (Alt + /)'}
        </button>
        <label className='switch'>
          <input type='checkbox' checked={!implicit} onChange={(e) => setImplicit(!e.target.checked)} />
          Chỉ quét thuộc tính role (như Facebook)
        </label>
        <label className='switch'>
          <input type='checkbox' checked={showAside} onChange={(e) => setShowAside(e.target.checked)} />
          Hiện cột bên
        </label>
      </div>
      {open && (
        <div className='lmd-menu' role='menu' aria-label='Các vùng trong trang' ref={menuRef} onKeyDown={onMenuKey}>
          {items.length === 0 && <div className='lmd-empty'>Không có vùng nào có tên</div>}
          {items.map((it, k) => (
            <div key={k} role='menuitem' tabIndex={k === active ? 0 : -1} className={k === active ? 'on' : ''} onClick={() => choose(it)} onFocus={() => setActive(k)}>
              {it.label}
            </div>
          ))}
        </div>
      )}
      <div className='lmd-page' ref={pageRef}>
        <header className='lmd-banner'>
          <b>Trang mẫu</b>
          <div role='search' aria-label='trang mẫu' className='lmd-search'>
            <span>Tìm:</span>
            <input className='navigation-focus' placeholder='Tìm trong trang mẫu' />
          </div>
        </header>
        <div className='lmd-body'>
          <nav aria-label='chính'>
            <a href='#a' onClick={(e) => e.preventDefault()}>
              Bảng tin
            </a>
            <a href='#b' onClick={(e) => e.preventDefault()}>
              Bạn bè
            </a>
          </nav>
          <div id='demo-content'>
            <h3 id='lmd-feed-title'>Bảng tin hôm nay</h3>
            <div role='region' aria-labelledby='lmd-feed-title'>
              <p>Bài đăng 1: vùng này lấy tên từ tiêu đề qua aria-labelledby.</p>
            </div>
            <div role='region'>
              <p>Vùng không tên: không vào menu.</p>
            </div>
          </div>
          {showAside && <aside>Gợi ý kết bạn</aside>}
        </div>
        <footer>Chân trang mẫu</footer>
      </div>
      <Log lines={lines} />
    </div>
  );
}
