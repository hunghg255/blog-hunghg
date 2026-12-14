import { useMemo, useState } from 'react';
import { MemoryStorage, NavigationPath, type PathChange } from '../lib/navigationPath';
import { Log, Stat, useLog } from './shared';

const PAGES = ['/home', '/groups/123', '/marketplace', '/profile'];
const OVERLAYS = ['photo_viewer', 'share_dialog', 'reactions_list'];

export default function NavPathDemo() {
  const storage = useMemo(() => new MemoryStorage(), []);
  const [clock, setClock] = useState(0);
  const [mode, setMode] = useState<'facebook' | 'fresh-only'>('facebook');
  const [nav, setNav] = useState(() => make());
  const [, force] = useState(0);
  const { lines, add, clear } = useLog(30);

  function make(restoreMode: 'facebook' | 'fresh-only' = 'facebook', now = 0) {
    const n = new NavigationPath({ storage, now: () => now * 1000, restoreMode, key: 'demo_nav', onListenerError: () => add('một người nghe ném lỗi, những người khác vẫn được báo', 'warn') });
    n.subscribe((c: PathChange) => {
      add(`${c.cause ?? 'set'}: ${c.source?.scriptPath ?? '∅'}${c.source?.topViewEndpoint ? ' [' + c.source.topViewEndpoint + ']' : ''} → ${c.dest?.scriptPath}${c.dest?.topViewEndpoint ? ' [' + c.dest.topViewEndpoint + ']' : ''}`);
      force((x) => x + 1);
    });
    return n;
  }

  function reload(after: number) {
    const now = clock + after;
    nav.shutdown();
    const n = make(mode, now);
    setClock(now);
    setNav(n);
    clear();
    const info = n.getPageInfo();
    add(`tải lại sau ${after}s: ${n.restoreResult}${info ? ` → khôi phục ${info.scriptPath}, điểm bấm ${JSON.stringify(n.getClickPoint())}` : ''}`, n.restoreResult === 'stale-but-used' ? 'err' : n.restoreResult === 'fresh' ? 'ok' : 'muted');
  }

  const page = nav.getPageInfo();
  const overlays = nav.getOverlays();

  return (
    <div className='page'>
      <p className='hint'>Đổi trang, mở và đóng lớp phủ, bấm "ghi điểm bấm", rồi tải lại trang sau 10 giây hoặc 60 giây để xem bản ghi trong sessionStorage (giả) được đọc lại thế nào. Bản ghi hết hạn sau 30 giây.</p>
      <div className='toolbar'>
        {PAGES.map((p) => (
          <button key={p} className='btn' onClick={() => nav.set(p, 'cat_' + p.length)}>
            {p}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {OVERLAYS.map((o) => (
          <span key={o} style={{ display: 'inline-flex', gap: 4 }}>
            <button className='btn' onClick={() => nav.openOverlay(o)}>
              mở {o}
            </button>
            <button className='btn' onClick={() => nav.closeOverlay(o)}>
              đóng
            </button>
          </span>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => (nav.setClickPoint({ x: 120 + clock, y: 48, target: 'a.story-link' }), add('ghi điểm bấm vào storage', 'muted'))}>
          Ghi điểm bấm
        </button>
        <button className='btn' onClick={() => reload(10)}>
          Tải lại sau 10s
        </button>
        <button className='btn' onClick={() => reload(60)}>
          Tải lại sau 60s
        </button>
        <button className='btn' onClick={() => (nav.subscribe(() => { throw new Error('lỗi trong người nghe'); }), add('đã thêm một người nghe luôn ném lỗi', 'muted'))}>
          Thêm người nghe lỗi
        </button>
        <label className='switch'>
          <input type='checkbox' checked={mode === 'facebook'} onChange={(e) => setMode(e.target.checked ? 'facebook' : 'fresh-only')} /> Đọc lại như bản gốc
        </label>
      </div>
      <div className='stats'>
        <Stat label='Trang hiện tại' value={page ? page.scriptPath + (page.restored ? ' (khôi phục)' : '') : '∅'} />
        <Stat label='Trang nguồn' value={nav.getSourcePageInfo()?.scriptPath ?? '∅'} />
        <Stat label='Lớp phủ' value={overlays.join(' > ') || 'không'} />
        <Stat label='Đỉnh' value={nav.getTopViewEndpoint() ?? '∅'} />
        <Stat label='Giờ giả' value={`${clock}s`} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
