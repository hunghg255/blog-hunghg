import { useEffect, useMemo, useRef, useState } from 'react';
import { createViewportBounds, ensureVisible, measureScrollbar, scrollTargetFor, type Bound } from '../lib/viewportBounds';
import { Log, useLog } from './shared';

const ITEMS = Array.from({ length: 30 }, (_, i) => i + 1);

export default function ViewportBoundsDemo() {
  const [, force] = useState(0);
  const vb = useMemo(() => createViewportBounds(() => force((n) => n + 1)), []);
  const [topH, setTopH] = useState(48);
  const [chatBar, setChatBar] = useState(true);
  const [target, setTarget] = useState(18);
  const [scrollbar, setScrollbar] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const topBound = useRef<Bound | null>(null);
  const chatBound = useRef<Bound | null>(null);
  const { lines, add } = useLog();

  useEffect(() => {
    topBound.current = vb.add('top', () => topH, { persistent: true });
    return () => topBound.current?.remove();
  }, [vb, topH]);

  useEffect(() => {
    if (chatBar && !chatBound.current) chatBound.current = vb.add('top', 32);
    if (!chatBar && chatBound.current) {
      chatBound.current.remove();
      chatBound.current = null;
    }
  }, [vb, chatBar]);

  useEffect(() => setScrollbar(measureScrollbar()), []);

  const geometry = () => {
    const el = box.current!.querySelector<HTMLElement>(`[data-item="${target}"]`)!;
    return { scrollY: box.current!.scrollTop, viewportHeight: box.current!.clientHeight, elementTop: el.offsetTop, elementHeight: el.offsetHeight };
  };

  const doEnsure = () => {
    const g = geometry();
    const r = ensureVisible(g, vb.get('top'));
    if (!r) return add(`Mục ${target} đã hiện đủ, không cuộn`, 'ok');
    box.current!.scrollTo({ top: r.scrollY, behavior: 'smooth' });
    add(`Mục ${target}: cuộn ${g.scrollY} → ${Math.round(r.scrollY)} (căn ${r.align === 'top' ? 'đỉnh' : 'đáy'}), thanh trên che ${vb.get('top')}px`);
  };

  const doJump = (center: boolean) => {
    const g = geometry();
    const y = scrollTargetFor(g.elementTop, g.viewportHeight, vb.get('top'), { center });
    box.current!.scrollTo({ top: y, behavior: 'smooth' });
    add(`Nhảy tới mục ${target}${center ? ' (giữa màn hình)' : ''}: scrollTop = ${Math.round(y)}`);
  };

  const softNav = () => {
    vb.clearPage();
    chatBound.current = null;
    setChatBar(false);
    add('Chuyển trang mềm: gỡ thanh theo trang, giữ thanh bền', 'warn');
  };

  const top = vb.get('top');
  return (
    <div className='page'>
      <p className='hint'>
        Khung dưới là một "màn hình" nhỏ. Thanh xanh là thanh bền (ở lại qua mọi trang), thanh xám là thanh theo trang. Khi hai thanh cùng ở cạnh trên,
        phần bị che là thanh <b>cao nhất</b>, không phải tổng.
      </p>
      <div className='toolbar'>
        <label>
          Thanh trên {topH}px <input type='range' min={0} max={120} value={topH} onChange={(e) => setTopH(+e.target.value)} />
        </label>
        <label className='switch'>
          <input type='checkbox' checked={chatBar} onChange={(e) => setChatBar(e.target.checked)} /> Thanh theo trang (32px)
        </label>
        <button className='btn' onClick={softNav}>
          Chuyển trang mềm
        </button>
      </div>
      <div className='toolbar'>
        <label>
          Mục <input type='number' min={1} max={30} value={target} onChange={(e) => setTarget(Math.min(30, Math.max(1, +e.target.value)))} style={{ width: 60 }} />
        </label>
        <button className='btn primary' onClick={doEnsure}>
          Cho hiện đủ
        </button>
        <button className='btn' onClick={() => doJump(false)}>
          Nhảy tới
        </button>
        <button className='btn' onClick={() => doJump(true)}>
          Nhảy tới, giữa màn hình
        </button>
        <span className='muted'>
          Bị che ở trên: {top}px · thanh cuộn của trình duyệt này: {scrollbar ?? '…'}px
        </span>
      </div>
      <div style={{ position: 'relative', border: '1px solid var(--border, #333)', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: '0 0 auto 0', height: topH, background: '#1877f2', opacity: 0.9, zIndex: 2, color: '#fff', fontSize: 12, padding: 4 }}>
          thanh bền
        </div>
        {chatBar && (
          <div style={{ position: 'absolute', inset: '0 0 auto 40%', height: 32, background: '#666', opacity: 0.9, zIndex: 3, color: '#fff', fontSize: 12, padding: 4 }}>
            thanh theo trang
          </div>
        )}
        <div ref={box} style={{ height: 300, overflow: 'auto', position: 'relative' }}>
          {ITEMS.map((i) => (
            <div key={i} data-item={i} style={{ height: i % 7 === 0 ? 220 : 56, borderBottom: '1px solid var(--border, #333)', padding: '6px 12px', background: i === target ? 'rgba(52,211,153,.18)' : undefined }}>
              Mục {i} {i % 7 === 0 && <span className='muted'>(mục cao)</span>}
            </div>
          ))}
        </div>
      </div>
      <Log lines={lines} />
    </div>
  );
}
