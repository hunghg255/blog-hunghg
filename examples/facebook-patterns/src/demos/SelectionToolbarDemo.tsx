import { useEffect, useRef, useState } from 'react';
import { getVisibleSelectionBox, isSingleLine, placeToolbar, unionRects, type Box, type Placement } from '../lib/selectionRects';
import { Log, Stat, useLog } from './shared';
import './SelectionToolbarDemo.css';

interface Info {
  rects: number;
  zeroWidth: number;
  single: boolean;
  naive: Box;
  fixed: Box;
}

const TOOLBAR = { w: 168, h: 38 };

export default function SelectionToolbarDemo() {
  const { lines, add, clear } = useLog(20);
  const areaRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Placement | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [showRects, setShowRects] = useState(true);
  const [rects, setRects] = useState<Box[]>([]);

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const sel = window.getSelection();
        const box = getVisibleSelectionBox(window);
        if (!sel || !box || !area.contains(sel.anchorNode) || !area.contains(sel.focusNode)) {
          setPlace(null);
          setInfo(null);
          setRects([]);
          return;
        }
        const list = Array.from(sel.getRangeAt(0).getClientRects());
        const origin = area.getBoundingClientRect();
        // Hợp "ngây thơ": lấy cả hình rộng 0, khung bị kéo tới cuối dòng trước.
        const naive = list.reduce<Box | null>(
          (a, r) => (a ? { top: Math.min(a.top, r.top), left: Math.min(a.left, r.left), right: Math.max(a.right, r.right), bottom: Math.max(a.bottom, r.bottom), width: 0, height: 0 } : { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: 0, height: 0 }),
          null,
        )!;
        naive.width = naive.right - naive.left;
        naive.height = naive.bottom - naive.top;
        const lineHeight = parseFloat(getComputedStyle(area).lineHeight) || 24;
        setInfo({ rects: list.length, zeroWidth: list.filter((r) => r.width === 0).length, single: isSingleLine(list, lineHeight), naive, fixed: unionRects(list) });
        setRects(list.map((r) => ({ top: r.top - origin.top, left: r.left - origin.left, right: r.right - origin.left, bottom: r.bottom - origin.top, width: r.width, height: r.height })));
        // Toạ độ trong khung nhìn; thanh dùng position: fixed nên khớp luôn.
        setPlace(placeToolbar(box, TOOLBAR, { width: document.documentElement.clientWidth, height: window.innerHeight }));
      });
    };
    document.addEventListener('selectionchange', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('selectionchange', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, []);

  const fmt = (b: Box) => `${Math.round(b.width)}×${Math.round(b.height)} tại (${Math.round(b.left)}, ${Math.round(b.top)})`;

  return (
    <div className='page sel-demo'>
      <h1>Thanh công cụ nổi theo vùng chọn</h1>
      <label className='switch'>
        <input type='checkbox' checked={showRects} onChange={(e) => setShowRects(e.target.checked)} /> vẽ từng hình chữ nhật của range
      </label>
      <div ref={areaRef} className='sel-area'>
        <p>
          Bôi đen một đoạn trong khung này. Thử bắt đầu kéo từ <b>cuối một dòng</b> xuống giữa dòng dưới: getClientRects trả về thêm một hình rộng 0 ở cuối dòng trên, và nếu gộp cả nó thì khung bị kéo
          lệch sang phải.
        </p>
        <p>
          Chọn sát mép trên của trang để thấy thanh lật xuống dưới, chọn sát mép phải để thấy thanh bị kẹp lại. Chữ <i>nghiêng</i>, <code>mã</code> và <a href='#/selection-rect'>liên kết</a> nằm trong các phần
          tử lồng nhau.
        </p>
        {showRects && rects.map((r, i) => <span key={i} className={`sel-rect${r.width === 0 ? ' zero' : ''}`} style={{ top: r.top, left: r.left, width: Math.max(r.width, 2), height: r.height }} />)}
      </div>
      {place && (
        <div className={`sel-toolbar ${place.side}`} style={{ top: place.top, left: place.left, width: TOOLBAR.w, height: TOOLBAR.h }} onMouseDown={(e) => e.preventDefault()}>
          {['B', 'I', 'U', 'Link'].map((k) => (
            <button key={k} className='sel-btn' onClick={() => add(`bấm ${k} với "${window.getSelection()?.toString().slice(0, 40)}"`, 'ok')}>
              {k}
            </button>
          ))}
        </div>
      )}
      <div className='stats'>
        <Stat label='số hình' value={info?.rects ?? 0} />
        <Stat label='hình rộng 0' value={info?.zeroWidth ?? 0} />
        <Stat label='một dòng' value={info ? (info.single ? 'có' : 'không') : '–'} />
        <Stat label='phía' value={place?.side === 'below' ? 'dưới' : place ? 'trên' : '–'} />
      </div>
      {info && (
        <p className='hint'>
          Gộp hết: {fmt(info.naive)}. Bỏ hình rộng 0: {fmt(info.fixed)}.
        </p>
      )}
      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
