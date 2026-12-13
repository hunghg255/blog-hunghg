import { useEffect, useRef, useState } from 'react';
import { createScrollAware, elementScrollEnv } from '../lib/scrollAware';
import { Stat } from './shared';

const PARAS = 30;

function fill(box: HTMLElement) {
  box.replaceChildren();
  for (let i = 1; i <= PARAS; i++) {
    const p = document.createElement('p');
    p.textContent = `Đoạn ${i}. Một bài viết dài trong bảng tin, có vài dòng chữ để chiếm chỗ và có thể đọc dở giữa chừng.`;
    p.dataset.n = String(i);
    p.style.margin = '0 0 12px';
    box.appendChild(p);
  }
  box.scrollTop = 0;
  const target = box.querySelector<HTMLElement>('[data-n="15"]')!;
  box.scrollTop = target.offsetTop - box.offsetTop;
}

/** đoạn đang ở đỉnh khung: chỗ người dùng đang đọc */
function readingAt(box: HTMLElement): string {
  const top = box.getBoundingClientRect().top;
  for (const el of Array.from(box.children) as HTMLElement[]) {
    if (el.getBoundingClientRect().bottom > top + 1) return el.dataset.n ?? el.textContent?.slice(0, 12) ?? '';
  }
  return '';
}

export default function ScrollAwareDemo() {
  const aware = useRef<HTMLDivElement>(null);
  const naive = useRef<HTMLDivElement>(null);
  const [, setTick] = useState(0);
  const [vetoed, setVetoed] = useState(0);
  const [veto, setVeto] = useState(false);
  const vetoRef = useRef(veto);
  vetoRef.current = veto;
  const added = useRef(0);

  useEffect(() => {
    fill(aware.current!);
    fill(naive.current!);
    setTick((t) => t + 1);
  }, []);

  const makeNew = () => {
    const p = document.createElement('p');
    p.textContent = `Bài mới ${++added.current} được chèn phía trên (ví dụ: bình luận vừa tải xong, quảng cáo, bài gợi ý).`;
    p.style.cssText = 'margin:0 0 12px;padding:12px;background:rgba(80,160,255,.15);border-radius:6px';
    p.dataset.n = 'mới ' + added.current;
    return p;
  };

  const insertAbove = () => {
    for (const [box, compensate] of [
      [aware.current!, true],
      [naive.current!, false],
    ] as const) {
      const anchor = box.querySelector<HTMLElement>('[data-n="5"]')!;
      const p = makeNew();
      if (compensate) {
        const sa = createScrollAware(elementScrollEnv(box), () => {
          if (vetoRef.current) {
            setVetoed((v) => v + 1);
            return false;
          }
        });
        sa.insert(p, () => box.insertBefore(p, anchor));
      } else box.insertBefore(p, anchor);
    }
    setTick((t) => t + 1);
  };

  const growAbove = () => {
    for (const [box, compensate] of [
      [aware.current!, true],
      [naive.current!, false],
    ] as const) {
      const el = box.querySelector<HTMLElement>('[data-n="3"]')!;
      const grow = () => {
        el.textContent += ' Thêm một câu dài nữa vì người khác vừa sửa bài, làm đoạn này cao lên vài dòng.';
      };
      if (compensate) createScrollAware(elementScrollEnv(box)).change(el, grow);
      else grow();
    }
    setTick((t) => t + 1);
  };

  const insertVisible = () => {
    for (const [box, compensate] of [
      [aware.current!, true],
      [naive.current!, false],
    ] as const) {
      const anchor = box.querySelector<HTMLElement>('[data-n="16"]')!;
      const p = makeNew();
      if (compensate) createScrollAware(elementScrollEnv(box)).insert(p, () => box.insertBefore(p, anchor));
      else box.insertBefore(p, anchor);
    }
    setTick((t) => t + 1);
  };

  const boxStyle = { height: 260, overflowY: 'auto', overflowAnchor: 'none', padding: 8, border: '1px solid rgba(128,128,128,.4)', borderRadius: 8 } as const;

  return (
    <div className='page'>
      <p className='hint'>
        Hai khung đang đọc tới đoạn 15. Chèn nội dung phía trên chỗ đang đọc: khung trái đo chiều cao trước và sau rồi cuộn bù đúng phần chênh, khung phải để chữ bị đẩy xuống. Chèn
        vào giữa khung nhìn thì cả hai đều không bù, vì người dùng đang nhìn thấy chỗ đó. Cả hai khung đều tắt scroll anchoring của trình duyệt (overflow-anchor: none) để thấy rõ.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={insertAbove}>
          Chèn bài phía trên chỗ đang đọc
        </button>
        <button className='btn' onClick={growAbove}>
          Làm đoạn 3 cao thêm
        </button>
        <button className='btn' onClick={insertVisible}>
          Chèn vào chỗ đang nhìn thấy
        </button>
        <label className='switch'>
          <input type='checkbox' checked={veto} onChange={(e) => setVeto(e.target.checked)} /> Nơi nghe sự kiện từ chối bù
        </label>
        <button
          className='btn'
          onClick={() => {
            fill(aware.current!);
            fill(naive.current!);
            added.current = 0;
            setTick((t) => t + 1);
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Khung có bù đang đọc' value={aware.current ? readingAt(aware.current) : '—'} />
        <Stat label='Khung không bù đang đọc' value={naive.current ? readingAt(naive.current) : '—'} />
        <Stat label='Lần bị từ chối bù' value={vetoed} />
      </div>
      <div className='split'>
        <div>
          <b>Có bù</b>
          <div ref={aware} style={boxStyle} onScroll={() => setTick((t) => t + 1)} />
        </div>
        <div>
          <b>Không bù</b>
          <div ref={naive} style={boxStyle} onScroll={() => setTick((t) => t + 1)} />
        </div>
      </div>
    </div>
  );
}
