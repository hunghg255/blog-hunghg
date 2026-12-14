import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { applyLikeCss, blindRects, holeClipPath, legacyBlindRects, type Blinds, type Box, type LegacyBlinds } from '../lib/spotlight';
import { Log, Stat, useLog } from './shared';

type Mode = 'legacy' | 'four' | 'clip';
const TARGETS = [
  { id: 'save', label: 'Nút Lưu (giữa trang)' },
  { id: 'search', label: 'Ô tìm kiếm (sát mép trái)' },
  { id: 'sticky', label: 'Thanh dính trên cùng (sticky)' },
] as const;
type TargetId = (typeof TARGETS)[number]['id'];

const BLIND: CSSProperties = { position: 'absolute', background: '#000', opacity: 0.8, pointerEvents: 'none' };
const EMPTY: Box = { top: 0, left: 0, width: 0, height: 0 };

export default function SpotlightDemo() {
  const { lines, add, clear } = useLog();
  const [mode, setMode] = useState<Mode>('legacy');
  const [target, setTarget] = useState<TargetId>('save');
  const [padding, setPadding] = useState(12);
  const [fraction, setFraction] = useState(true);
  const [legacy, setLegacy] = useState<LegacyBlinds | null>(null);
  const [fresh, setFresh] = useState<Blinds | null>(null);
  const [drift, setDrift] = useState(0);
  const prevLegacy = useRef<Record<string, Box>>({});
  const wrap = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const els = useRef<Partial<Record<TargetId, HTMLElement | null>>>({});

  const measure = useCallback(() => {
    const w = wrap.current!.getBoundingClientRect();
    const r = els.current[target]!.getBoundingClientRect();
    return { w, r: { top: r.top - w.top, left: r.left - w.left, right: r.right - w.left, bottom: r.bottom - w.top } };
  }, [target]);

  // Bản gốc: tính một lần lúc hiện (và khi đổi cỡ cửa sổ), theo toạ độ nội dung của khung cuộn.
  const showLegacy = useCallback(() => {
    const { w, r } = measure();
    const st = scroller.current!.scrollTop;
    const doc = { width: scroller.current!.scrollWidth, height: scroller.current!.scrollHeight };
    const next = legacyBlindRects({ top: r.top + st, left: r.left, right: r.right, bottom: r.bottom + st }, doc, { top: padding, right: padding, bottom: padding, left: padding });
    setLegacy(next);
    const neg = (['top', 'right', 'bottom', 'left'] as const).filter((k) => next[k].width < 0 || next[k].height < 0);
    add(`Bản gốc tính bốn tấm (khung ${Math.round(w.width)}×${Math.round(w.height)})${neg.length ? `, tấm ${neg.join(', ')} có kích thước âm` : ''}`, neg.length ? 'warn' : 'ok');
  }, [measure, padding, add]);

  const updateFresh = useCallback(() => {
    const { w, r } = measure();
    setFresh(blindRects(r, { width: w.width, height: w.height }, { padding, dpr: window.devicePixelRatio }));
  }, [measure, padding]);

  useLayoutEffect(() => {
    if (mode === 'legacy') showLegacy();
    else updateFresh();
  }, [mode, target, padding, fraction, showLegacy, updateFresh]);

  useEffect(() => {
    const s = scroller.current!;
    const onScroll = () => {
      if (mode !== 'legacy') updateFresh();
      const { r } = measure();
      if (mode === 'legacy' && legacy) setDrift(Math.round(Math.abs(legacy.hole.top + padding - s.scrollTop - r.top)));
      else setDrift(0);
    };
    s.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', mode === 'legacy' ? showLegacy : updateFresh);
    return () => {
      s.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', mode === 'legacy' ? showLegacy : updateFresh);
    };
  }, [mode, legacy, padding, measure, showLegacy, updateFresh]);

  const legacyBoxes = legacy
    ? (['top', 'right', 'bottom', 'left'] as const).map((k) => {
        const shown = applyLikeCss(prevLegacy.current[k] ?? EMPTY, legacy[k]);
        prevLegacy.current[k] = shown;
        return [k, shown] as const;
      })
    : [];
  const negCount = legacy ? (['top', 'right', 'bottom', 'left'] as const).filter((k) => legacy[k].width < 0 || legacy[k].height < 0).length : 0;
  const off = fraction ? 0.37 : 0;
  const ref = (id: TargetId) => (el: HTMLElement | null) => {
    els.current[id] = el;
  };

  return (
    <div className='page'>
      <p className='hint'>
        Chọn phần tử cần làm nổi bật, rồi cuộn khung bên dưới. Bản gốc tính bốn tấm che một lần theo toạ độ nội dung; bản mới tính lại theo
        khung nhìn mỗi lần cuộn. Tấm che ở demo không chặn chuột để bạn cuộn được.
      </p>
      <div className='toolbar'>
        {TARGETS.map((t) => (
          <button key={t.id} className={'btn' + (t.id === target ? ' active' : '')} onClick={() => setTarget(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className={'btn' + (mode === 'legacy' ? ' active' : '')} onClick={() => setMode('legacy')}>
          Bốn tấm (bản gốc)
        </button>
        <button className={'btn' + (mode === 'four' ? ' active' : '')} onClick={() => setMode('four')}>
          Bốn tấm (bản mới)
        </button>
        <button className={'btn' + (mode === 'clip' ? ' active' : '')} onClick={() => setMode('clip')}>
          Một lớp clip-path
        </button>
        <label>
          Đệm <input type='range' min={0} max={24} value={padding} onChange={(e) => setPadding(Number(e.target.value))} /> {padding}px
        </label>
        <label>
          <input type='checkbox' checked={fraction} onChange={(e) => setFraction(e.target.checked)} /> Toạ độ lẻ (+0,37px)
        </label>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div ref={wrap} style={{ position: 'relative', height: 300, border: '1px solid #8884', borderRadius: 6, overflow: 'hidden' }}>
        <div ref={scroller} style={{ height: '100%', overflow: 'auto' }}>
          <div style={{ position: 'relative', paddingBottom: 400 }}>
            <div
              ref={ref('sticky')}
              style={{ position: 'sticky', top: 0, zIndex: 1, padding: '8px 12px', background: '#1877f2', color: '#fff', fontWeight: 600, marginTop: off }}
            >
              Thanh dính trên cùng
            </div>
            <div style={{ padding: 12, lineHeight: 1.6 }}>
              <p>Cuộn xuống để thấy thanh dính đứng yên còn nội dung trượt đi.</p>
              <p>Một đoạn chữ để có chỗ cuộn. Một đoạn chữ để có chỗ cuộn.</p>
            </div>
            <input ref={ref('search')} placeholder='Tìm kiếm' style={{ marginLeft: 4, marginTop: off, width: 140 }} />
            <div style={{ padding: 12 }}>
              <p>Thêm vài dòng để nút Lưu nằm giữa khung.</p>
              <button ref={ref('save')} className='btn' style={{ marginLeft: 160, marginTop: off }}>
                Lưu
              </button>
              <p>Nội dung tiếp theo…</p>
            </div>
            {mode === 'legacy' && legacyBoxes.map(([k, b]) => <div key={k} style={{ ...BLIND, top: b.top, left: b.left, width: b.width, height: b.height }} />)}
          </div>
        </div>
        {mode === 'four' &&
          fresh &&
          (['top', 'right', 'bottom', 'left'] as const).map((k) => (
            <div key={k} style={{ ...BLIND, top: fresh[k].top, left: fresh[k].left, width: fresh[k].width, height: fresh[k].height }} />
          ))}
        {mode === 'clip' && fresh && (
          <div style={{ ...BLIND, inset: 0, clipPath: holeClipPath(fresh.hole, { width: wrap.current?.clientWidth ?? 0, height: wrap.current?.clientHeight ?? 0 }) }} />
        )}
      </div>
      <div className='stats'>
        <Stat label='Tấm che có kích thước âm' value={mode === 'legacy' ? negCount : 0} />
        <Stat label='Lệch khỏi phần tử khi cuộn' value={`${drift}px`} />
        <Stat label='Số phần tử phủ' value={mode === 'clip' ? 1 : 4} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
