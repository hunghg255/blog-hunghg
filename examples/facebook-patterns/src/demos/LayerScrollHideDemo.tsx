import { useState } from 'react';
import { legacyBorder, legacyOut, shouldHide } from '../lib/layerScrollHide';
import type { Rect } from '../lib/layerScrollHide';
import { Stat } from './shared';

const LIST: Rect = { top: 0, left: 0, bottom: 200, right: 200 };
const ROW_TOP = 240; // vị trí hàng có nút mở, trong nội dung danh sách
const ROW_H = 32;
const CONTENT_H = 640;

type Placement = 'below' | 'right' | 'tall';
const PLACEMENTS: Array<[Placement, string]> = [
  ['below', 'Popover ngay dưới nút, trong danh sách'],
  ['right', 'Popover portal ra bên phải'],
  ['tall', 'Popover cao hơn danh sách'],
];

function geometry(scroll: number, placement: Placement) {
  const anchor: Rect = { top: ROW_TOP - scroll, bottom: ROW_TOP - scroll + ROW_H, left: 8, right: 192 };
  let pop: Rect;
  if (placement === 'right') pop = { top: anchor.top, bottom: anchor.top + 120, left: 212, right: 352 };
  else if (placement === 'below') pop = { top: anchor.bottom + 4, bottom: anchor.bottom + 134, left: 24, right: 176 };
  else pop = { top: anchor.top - 40, bottom: anchor.top + 190, left: 24, right: 176 };
  return { anchor, pop };
}

type Rule = { label: string; hide: (g: ReturnType<typeof geometry>) => boolean };
const RULES: Rule[] = [
  { label: 'Gốc "ra ngoài" (đo popover)', hide: (g) => legacyOut(g.pop, LIST) },
  { label: 'Gốc "chạm mép" (đo popover)', hide: (g) => legacyBorder(g.pop, LIST) },
  { label: 'Mới "khuất hẳn" (đo nút mở)', hide: (g) => shouldHide(g.anchor, [LIST], { policy: 'out' }) },
  { label: 'Mới "bị cắt" (đo nút mở)', hide: (g) => shouldHide(g.anchor, [LIST], { policy: 'clipped' }) },
];

/** Popover mở ở `from`; cuộn dần tới `to`, mỗi bước 2px là một sự kiện scroll. Trả về vị trí bị đóng. */
function closedAt(rule: Rule, placement: Placement, from: number, to: number): number | null {
  if (from === to) return null;
  const step = to > from ? 2 : -2;
  for (let y = from + step; step > 0 ? y <= to : y >= to; y += step) if (rule.hide(geometry(y, placement))) return y;
  return null;
}

export default function LayerScrollHideDemo() {
  const [placement, setPlacement] = useState<Placement>('below');
  const [scroll, setScroll] = useState(230);
  const [openedAt, setOpenedAt] = useState(230);
  const g = geometry(scroll, placement);
  const results = RULES.map((r) => ({ rule: r, at: closedAt(r, placement, openedAt, scroll) }));
  const anchorVisible = !shouldHide(g.anchor, [LIST], { policy: 'out' });

  return (
    <div className='page'>
      <p className='hint'>
        Danh sách bên trái tự cuộn, hàng xanh là nút mở popover. Bấm "Mở lại popover ở đây", rồi kéo thanh trượt để cuộn danh sách. Bốn luật
        đóng được so cùng lúc: hai luật của bản gốc đo khung của popover, hai luật mới đo nút mở.
      </p>
      <div className='toolbar'>
        {PLACEMENTS.map(([p, label]) => (
          <button key={p} className={`btn${p === placement ? ' active' : ''}`} onClick={() => (setPlacement(p), setOpenedAt(scroll))}>
            {label}
          </button>
        ))}
        <button className='btn' onClick={() => setOpenedAt(scroll)}>
          Mở lại popover ở đây
        </button>
      </div>
      <input
        type='range'
        min={0}
        max={CONTENT_H - (LIST.bottom - LIST.top)}
        value={scroll}
        onChange={(e) => setScroll(Number(e.target.value))}
        style={{ width: '100%' }}
        aria-label='Cuộn danh sách'
      />
      <div style={{ position: 'relative', height: 240, marginTop: 8 }}>
        <div style={{ position: 'absolute', top: LIST.top, left: LIST.left, width: 200, height: 200, border: '2px solid #64748b', overflow: 'hidden', borderRadius: 6 }}>
          {Array.from({ length: CONTENT_H / ROW_H }, (_, i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                top: i * ROW_H - scroll,
                left: 8,
                width: 184,
                height: ROW_H - 4,
                background: i * ROW_H === ROW_TOP ? '#1877f2' : 'rgba(148,163,184,.15)',
                color: i * ROW_H === ROW_TOP ? 'white' : 'inherit',
                fontSize: 12,
                padding: '6px 8px',
                boxSizing: 'border-box',
                borderRadius: 4,
              }}
            >
              {i * ROW_H === ROW_TOP ? 'Nút mở ⋯' : `Hàng ${i + 1}`}
            </div>
          ))}
        </div>
        <div
          style={{
            position: 'absolute',
            top: g.pop.top,
            left: g.pop.left,
            width: g.pop.right - g.pop.left,
            height: g.pop.bottom - g.pop.top,
            border: '1px dashed #fcd34d',
            borderRadius: 6,
            fontSize: 12,
            padding: 6,
            boxSizing: 'border-box',
            opacity: 0.8,
          }}
        >
          Popover
        </div>
      </div>
      <div className='log'>
        {results.map(({ rule, at }) => (
          <div key={rule.label} className={at === null ? 'ok' : 'warn'}>
            {rule.label}: {at === null ? 'vẫn mở' : `đã đóng ở vị trí cuộn ${at}`}
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Mở ở / đang ở' value={`${openedAt} / ${scroll}`} />
        <Stat label='Nút mở còn thấy' value={anchorVisible ? 'có' : 'không'} />
        <Stat label='Luật đã đóng' value={`${results.filter((r) => r.at !== null).length} / ${RULES.length}`} />
      </div>
    </div>
  );
}
