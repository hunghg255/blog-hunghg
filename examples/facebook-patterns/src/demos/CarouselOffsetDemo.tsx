import { useState } from 'react';
import { isItemVisible, isLastItemVisible, maxScroll, needsNextArrow, offsetFor, type CarouselLayout } from '../lib/carouselOffset';
import { Stat } from './shared';
import './CarouselOffsetDemo.css';

const COLORS = ['#7dd3fc', '#fcd34d', '#34d399', '#ff8a3d', '#c4b5fd', '#f2466b', '#b9b9c6'];

export default function CarouselOffsetDemo() {
  const [viewport, setViewport] = useState(340);
  const [count, setCount] = useState(7);
  const [centered, setCentered] = useState(true);
  const [aligned, setAligned] = useState(true);
  const [keepStart, setKeepStart] = useState(false);
  const [rtl, setRtl] = useState(false);
  const [index, setIndex] = useState(0);

  const items = Array.from({ length: count }, (_, i) => ({ size: i % 3 === 1 ? 160 : 120, marginStart: 0, marginEnd: 12 }));
  const layout: CarouselLayout = { viewport, viewportBorder: 0, items, centered, edgesAligned: aligned, keepShortStripAtStart: keepStart };
  const i = Math.min(index, count - 1);
  const offset = offsetFor(layout, i);
  const max = maxScroll(layout);
  const next = needsNextArrow(layout, i);
  const lastVisible = isLastItemVisible(layout, offset, i);

  return (
    <div className='page cod-demo'>
      <p className='hint'>
        Thẻ đang chọn có viền sáng. Bật "căn giữa" mà tắt "căn đầu cuối" để thấy khoảng hở ở đầu và cuối dải. Giảm số thẻ xuống 2 để thấy dải ngắn bị đẩy sang phải.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={centered} onChange={(e) => setCentered(e.target.checked)} />
          Căn giữa
        </label>
        <label className='switch'>
          <input type='checkbox' checked={aligned} onChange={(e) => setAligned(e.target.checked)} />
          Căn đầu cuối
        </label>
        <label className='switch'>
          <input type='checkbox' checked={keepStart} onChange={(e) => setKeepStart(e.target.checked)} />
          Giữ dải ngắn ở đầu
        </label>
        <label className='switch'>
          <input type='checkbox' checked={rtl} onChange={(e) => setRtl(e.target.checked)} />
          Chữ phải sang trái
        </label>
      </div>
      <div className='toolbar'>
        <label>
          Khung rộng {viewport}px <input type='range' min={200} max={560} step={20} value={viewport} onChange={(e) => setViewport(+e.target.value)} />
        </label>
        <label>
          Số thẻ{' '}
          <select value={count} onChange={(e) => setCount(+e.target.value)}>
            <option value={2}>2</option>
            <option value={4}>4</option>
            <option value={7}>7</option>
          </select>
        </label>
      </div>
      <div className='cod-frame' dir={rtl ? 'rtl' : 'ltr'}>
        <button className='btn cod-arrow' disabled={i === 0} onClick={() => setIndex(i - 1)} aria-label='Thẻ trước'>
          ‹
        </button>
        <div className='cod-viewport' style={{ width: viewport }}>
          <div className='cod-strip' style={{ transform: `translateX(${rtl ? -offset : offset}px)` }}>
            {items.map((it, k) => (
              <button
                key={k}
                className={`cod-card ${k === i ? 'cur' : ''} ${isItemVisible(layout, offset, k) ? 'in' : ''}`}
                style={{ width: it.size, marginInlineEnd: it.marginEnd, background: COLORS[k % COLORS.length] }}
                onClick={() => setIndex(k)}
              >
                {k + 1}
              </button>
            ))}
          </div>
        </div>
        <button className='btn cod-arrow' disabled={!next || i === count - 1} onClick={() => setIndex(i + 1)} aria-label='Thẻ sau'>
          ›
        </button>
      </div>
      <div className='stats'>
        <Stat label='độ dịch' value={`${offset}px`} />
        <Stat label='dịch tối đa' value={max === Infinity ? 'không giới hạn' : `${max}px`} />
        <Stat label='còn cần mũi tên tiếp' value={next ? 'có' : 'không'} />
        <Stat label='thẻ cuối đã lọt khung' value={lastVisible ? 'có' : 'không'} />
      </div>
      <p className='hint'>
        Thẻ mờ là thẻ không lọt hẳn trong khung. Độ dịch = −min(dịch tối đa, vị trí thẻ − khoảng chừa để căn giữa). Ở chế độ chữ phải sang trái, dải dịch bằng margin-right thay vì margin-left.
      </p>
    </div>
  );
}
