import { useLayoutEffect, useRef, useState } from 'react';
import { fitEllipsis } from '../lib/fitEllipsis';
import { Stat } from './shared';

const SEGS = [
  'Lan Anh',
  ' đã chia sẻ một kỷ niệm ở ',
  'Quán cà phê Cũ',
  ' cùng với mười hai người bạn khác, những buổi chiều mưa ở phố cổ Hà Nội, tiếng rao đêm và mùi bánh mì nướng.',
];
const LINK = [true, false, true, false];

export default function FitEllipsisDemo() {
  const [lines, setLines] = useState(2);
  const [width, setWidth] = useState(280);
  const [legacy, setLegacy] = useState(false);
  const [out, setOut] = useState<{ segs: string[]; probes: number }>({ segs: SEGS, probes: 0 });
  const probeBox = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = probeBox.current;
    if (!box) return;
    const spans = Array.from(box.children) as HTMLSpanElement[];
    const lh = parseFloat(getComputedStyle(box).lineHeight) || 20;
    const r = fitEllipsis(
      SEGS,
      (segs) => {
        segs.forEach((s, i) => (spans[i].textContent = s));
        return box.offsetHeight;
      },
      Math.round(lh * lines),
      { legacyCharRange: legacy },
    );
    setOut({ segs: r.segments, probes: r.probes });
  }, [lines, width, legacy]);

  const style = { width, lineHeight: '20px', fontSize: 14 } as const;
  return (
    <div className='page'>
      <p className='hint'>
        Đoạn chữ có bốn nút (hai cái là link). Đổi số dòng và bề rộng: thư viện tìm nhị phân số từ giữ lại ở nút cuối, không vừa thì lùi sang
        nút trước. Bên phải là `line-clamp` của CSS để so.
      </p>
      <div className='toolbar'>
        {[1, 2, 3].map((n) => (
          <button key={n} className={'btn' + (n === lines ? ' active' : '')} onClick={() => setLines(n)}>
            {n} dòng
          </button>
        ))}
        {[180, 280, 380].map((w) => (
          <button key={w} className={'btn' + (w === width ? ' active' : '')} onClick={() => setWidth(w)}>
            rộng {w}px
          </button>
        ))}
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div className='card' style={style}>
          {out.segs.map((s, i) => (LINK[i] ? <a key={i}>{s}</a> : <span key={i}>{s}</span>))}
        </div>
        <div
          className='card'
          style={{ ...style, display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
        >
          {SEGS.map((s, i) => (LINK[i] ? <a key={i}>{s}</a> : <span key={i}>{s}</span>))}
        </div>
      </div>
      <div ref={probeBox} aria-hidden style={{ ...style, position: 'absolute', visibility: 'hidden', left: -9999, top: 0 }}>
        {SEGS.map((_, i) => (
          <span key={i} />
        ))}
      </div>
      <div className='stats'>
        <Stat label='Số lần đo' value={out.probes} />
        <Stat label='Chiều cao tối đa' value={`${lines * 20}px`} />
      </div>
    </div>
  );
}
