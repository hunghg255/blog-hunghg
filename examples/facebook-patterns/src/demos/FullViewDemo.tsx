import { useMemo, useState } from 'react';
import { EMPTY, crossingGate, denseThresholds, legacyStep, nextCorners, sampleAt, thresholdsFor } from '../lib/fullView';
import type { Corners, Layout } from '../lib/fullView';
import { Stat } from './shared';

const VIEW_H = 200;
const VIEW_W = 220;
const CARDS: Array<{ label: string; height: number }> = [
  { label: 'Thẻ thấp (150px)', height: 150 },
  { label: 'Thẻ cao gấp 1.5 khung', height: 300 },
  { label: 'Thẻ cao gấp 2.5 khung', height: 500 },
];
const THRESHOLDS: Array<{ label: string; make: (h: number) => number[] }> = [
  { label: 'Threshold [0, 0.5, 1]', make: () => [0, 0.5, 1] },
  { label: 'Threshold 21 mức', make: () => denseThresholds(20) },
  { label: 'Threshold theo chiều cao', make: (h) => thresholdsFor(h, VIEW_H, 8) },
];
const TOP = 260;

interface Trace {
  calls: number;
  legacy: Corners;
  fresh: Corners;
  legacyFiredAt: number | null;
  freshFiredAt: number | null;
}

/** Chạy lại từ đầu tới vị trí cuộn hiện tại, để kết quả chỉ phụ thuộc thanh trượt. */
function replay(layout: Layout, thresholds: number[], until: number): Trace {
  const gate = crossingGate(thresholds);
  const t: Trace = { calls: 0, legacy: EMPTY, fresh: EMPTY, legacyFiredAt: null, freshFiredAt: null };
  for (let y = 0; y <= until; y += 2) {
    const s = sampleAt(layout, y);
    if (!gate(s.ratio, s.visible)) continue;
    t.calls++;
    const a = legacyStep(t.legacy, s);
    const b = nextCorners(t.fresh, s);
    t.legacy = a.corners;
    t.fresh = b.corners;
    if (a.fire && t.legacyFiredAt === null) t.legacyFiredAt = y;
    if (b.fire && t.freshFiredAt === null) t.freshFiredAt = y;
  }
  return t;
}

const mark = (on: boolean) => (on ? '✓' : '·');

export default function FullViewDemo() {
  const [card, setCard] = useState(2);
  const [th, setTh] = useState(0);
  const [scroll, setScroll] = useState(0);
  const height = CARDS[card].height;
  const layout: Layout = { top: TOP, left: 0, width: VIEW_W, height, viewportWidth: VIEW_W, viewportHeight: VIEW_H };
  const thresholds = useMemo(() => THRESHOLDS[th].make(height), [th, height]);
  const trace = replay(layout, thresholds, scroll);
  const now = sampleAt(layout, scroll);
  const max = TOP + height + 20;

  return (
    <div className='page'>
      <p className='hint'>
        Kéo thanh trượt để cuộn. Khung xám là màn hình, thẻ xanh là bài viết. Thẻ được tính là "đã xem trọn" khi mép trên và mép dưới của nó
        lần lượt đã vào khung, không cần vào cùng lúc. Callback chỉ chạy khi ratio đi qua một threshold, nên danh sách threshold quyết định
        thẻ cao có bao giờ được tính hay không.
      </p>
      <div className='toolbar'>
        {CARDS.map((c, i) => (
          <button key={c.label} className={`btn${i === card ? ' active' : ''}`} onClick={() => (setCard(i), setScroll(0))}>
            {c.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {THRESHOLDS.map((t, i) => (
          <button key={t.label} className={`btn${i === th ? ' active' : ''}`} onClick={() => setTh(i)}>
            {t.label}
          </button>
        ))}
      </div>
      <input
        type='range'
        min={0}
        max={max}
        value={scroll}
        onChange={(e) => setScroll(Number(e.target.value))}
        style={{ width: '100%' }}
        aria-label='Vị trí cuộn'
      />
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: VIEW_W, height: VIEW_H, border: '2px solid #64748b', overflow: 'hidden', borderRadius: 6 }}>
          <div
            style={{
              position: 'absolute',
              left: 0,
              width: VIEW_W,
              top: TOP - scroll,
              height,
              background: 'linear-gradient(#1877f2, #0b4fa8)',
              color: 'white',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: 6,
              boxSizing: 'border-box',
              fontSize: 12,
            }}
          >
            <span>↖ góc trên trái</span>
            <span style={{ alignSelf: 'flex-end' }}>góc dưới phải ↘</span>
          </div>
        </div>
        <div className='log' style={{ flex: 1, minWidth: 220 }}>
          <div className='muted'>Threshold: {thresholds.map((x) => +x.toFixed(3)).join(', ')}</div>
          <div className='muted'>Ratio lớn nhất thẻ này đạt được: {Math.min(1, VIEW_H / height).toFixed(2)}</div>
          <div className={trace.legacy.fired ? 'ok' : 'warn'}>
            Bản gốc: trên trái {mark(trace.legacy.topLeft)} · dưới phải {mark(trace.legacy.bottomRight)}
            {trace.legacyFiredAt !== null ? ` · tính là xem trọn ở vị trí ${trace.legacyFiredAt}` : ''}
          </div>
          <div className={trace.fresh.fired ? 'ok' : 'warn'}>
            Bản mới: trên trái {mark(trace.fresh.topLeft)} · dưới phải {mark(trace.fresh.bottomRight)}
            {trace.freshFiredAt !== null ? ` · tính là xem trọn ở vị trí ${trace.freshFiredAt}` : ''}
          </div>
          {!now.visible && scroll > TOP ? <div className='muted'>Thẻ đã ra khỏi khung: lượt hiện sau bắt đầu lại từ đầu.</div> : null}
        </div>
      </div>
      <div className='stats'>
        <Stat label='Callback IO đã nhận' value={trace.calls} />
        <Stat label='Ratio hiện tại' value={now.ratio.toFixed(3)} />
        <Stat label='Đã xem trọn (gốc / mới)' value={`${trace.legacyFiredAt !== null ? 'có' : 'chưa'} / ${trace.freshFiredAt !== null ? 'có' : 'chưa'}`} />
      </div>
    </div>
  );
}
