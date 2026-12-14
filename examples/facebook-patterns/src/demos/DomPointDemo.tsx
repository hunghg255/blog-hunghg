import { useState } from 'react';
import { between, LegacyDomVector, point, toSpace, translate, vec, type Point, type Space, type Vec } from '../lib/domPoint';
import { Stat } from './shared';

const BUTTON_DOC = { x: 100, y: 500 };
const BUTTON_SIZE = { w: 80, h: 20 };
const MOUSE_VIEW = { x: 40, y: 120 };
const VIEWPORT = { w: 1024, h: 768 };

const fmt = (v: { x: number; y: number }) => `(${v.x}, ${v.y})`;
const fmtP = (p: Point<Space>) => `${fmt(p)} ${p.space}`;
const fmtV = (v: Vec) => `${fmt(v)} độ dời`;

function attempt(f: () => string): string {
  try {
    return f();
  } catch (e) {
    return 'ném lỗi: ' + (e as Error).message;
  }
}

export default function DomPointDemo() {
  const [scrollY, setScrollY] = useState(300);
  const scroll = { x: 0, y: scrollY };
  const get = () => scroll;
  const L = (x: number, y: number, d?: string) => new LegacyDomVector(x, y, d, get);

  const posL = L(BUTTON_DOC.x, BUTTON_DOC.y, 'document');
  const sizeL = L(BUTTON_SIZE.w, BUTTON_SIZE.h);
  const mouseL = L(MOUSE_VIEW.x, MOUSE_VIEW.y, 'viewport');

  const pos = point('document', BUTTON_DOC.x, BUTTON_DOC.y);
  const size = vec(BUTTON_SIZE.w, BUTTON_SIZE.h);
  const mouse = point('viewport', MOUSE_VIEW.x, MOUSE_VIEW.y);

  const rows: { label: string; legacy: string; fixed: string; same: boolean }[] = [];
  const push = (label: string, legacy: string, fixed: string, same: boolean) => rows.push({ label, legacy, fixed, same });

  push('Góc dưới phải nút: vị trí + kích thước', posL.add(sizeL).toString(), fmtP(translate(pos, size)), true);
  push(
    'Viết ngược: kích thước + vị trí, rồi đổi sang viewport',
    sizeL.add(posL).convertTo('viewport').toString(),
    fmtP(toSpace(translate(pos, size), 'viewport', scroll)),
    false,
  );
  const legacyDelta = mouseL.sub(posL);
  const fixedDelta = between(toSpace(pos, 'viewport', scroll), mouse);
  push('Từ góc nút tới con trỏ: chuột − nút', legacyDelta.toString(), fmtV(fixedDelta), legacyDelta.y === fixedDelta.y);
  push(
    'Đổi sang hệ gõ nhầm "viewpoint"',
    posL.convertTo('viewpoint').toString(),
    attempt(() => fmtP(toSpace(pos, 'viewpoint' as Space, scroll))),
    false,
  );
  push(
    'Kích thước khung nhìn đổi sang document',
    L(VIEWPORT.w, VIEWPORT.h, 'viewport').convertTo('document').toString(),
    'kích thước là độ dời, không có hàm đổi hệ (TS báo lỗi)',
    scrollY === 0,
  );
  push(
    'Cộng chuỗi CSS "10px", "5px"',
    posL.add('10px', '5px').toString(),
    attempt(() => fmtP(translate(pos, vec(Number('10px'), Number('5px'))))),
    false,
  );

  const wrong = rows.filter((r) => !r.same).length;

  return (
    <div className='page'>
      <p className='hint'>
        Nút nằm ở {fmt(BUTTON_DOC)} theo tài liệu, cỡ {BUTTON_SIZE.w}×{BUTTON_SIZE.h}. Con trỏ ở {fmt(MOUSE_VIEW)} theo khung nhìn.
        Kéo thanh cuộn giả lập để xem phép tính nào lệch theo vị trí cuộn.
      </p>
      <div className='toolbar'>
        <label>
          scrollY = {scrollY}{' '}
          <input type='range' min={0} max={600} step={50} value={scrollY} onChange={(e) => setScrollY(Number(e.target.value))} />
        </label>
      </div>
      <div className='log'>
        {rows.map((r) => (
          <div key={r.label} className={r.same ? 'ok' : 'warn'}>
            {r.label}: gốc {r.legacy} · mới {r.fixed}
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Nút theo viewport' value={fmtP(toSpace(pos, 'viewport', scroll))} />
        <Stat label='Dòng bản gốc sai' value={wrong} />
        <Stat label='Chuột − nút lệch' value={`${Math.abs(legacyDelta.y - fixedDelta.y)} px`} />
      </div>
    </div>
  );
}
