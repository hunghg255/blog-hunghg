import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { FRESH_OPTIONS, HoverMenu, LEGACY_OPTIONS, fakeClock } from '../lib/hoverMenu';
import type { HoverMenuOptions, MenuEvent, PointerKind, Zone } from '../lib/hoverMenu';
import { Log, Stat, useLog } from './shared';

const ITEMS = ['Lưu bài viết', 'Ẩn bài viết', 'Báo cáo'];

function describe(e: MenuEvent): string {
  switch (e.type) {
    case 'open':
      return e.by === 'hover' ? 'Mở menu vì rê chuột vào nút' : 'Mở menu vì click';
    case 'close':
      return e.by === 'leave' ? 'Đóng menu vì chuột rời đi' : e.by === 'select' ? 'Đóng menu sau khi chọn' : 'Đóng menu vì click nút';
    case 'swallow':
      return `Nuốt click vào ${e.zone === 'trigger' ? 'nút' : 'mục trong menu'}, mới ${Math.round(e.sinceEnterMs)}ms sau lần rê vào`;
    case 'select':
      return `Chọn "${e.item}"`;
  }
}

type Script = { label: string; play: (m: HoverMenu, advance: (ms: number) => void) => void };
const SCRIPTS: Script[] = [
  {
    label: 'Chạm màn hình (touch)',
    play: (m, adv) => {
      m.enter('trigger', 'touch');
      adv(5);
      m.click('trigger');
    },
  },
  {
    label: 'Đi qua khe 8px giữa nút và menu',
    play: (m, adv) => {
      m.enter('trigger');
      adv(300);
      m.leave('trigger', null);
      adv(60);
      if (m.open) m.enter('menu');
      adv(400);
      m.click('menu', ITEMS[0]);
    },
  },
  {
    label: 'Vào menu rồi chọn ngay sau 180ms',
    play: (m, adv) => {
      m.enter('trigger');
      adv(400);
      m.leave('trigger', 'menu');
      m.enter('menu');
      adv(180);
      m.click('menu', ITEMS[1]);
    },
  },
];

export default function HoverMenuDemo() {
  const { lines, add, clear } = useLog();
  const [fresh, setFresh] = useState(true);
  const [open, setOpen] = useState(false);
  const [swallowed, setSwallowed] = useState(0);
  const [leaveCloses, setLeaveCloses] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const menu = useRef<HoverMenu | null>(null);

  useEffect(() => {
    const m = new HoverMenu(fresh ? FRESH_OPTIONS : LEGACY_OPTIONS, (e) => {
      add(describe(e), e.type === 'swallow' ? 'warn' : e.type === 'select' ? 'ok' : 'muted');
      if (e.type === 'swallow') setSwallowed((n) => n + 1);
      if (e.type === 'close' && e.by === 'leave') setLeaveCloses((n) => n + 1);
      if (e.type === 'select') setPicked(e.item);
      setOpen(m.open);
    });
    menu.current = m;
    setOpen(false);
    return () => m.dispose();
  }, [fresh, add]);

  const zoneOf = (el: EventTarget | null): Zone | null =>
    el instanceof Element ? ((el.closest('[data-zone]')?.getAttribute('data-zone') as Zone | null) ?? null) : null;
  const kind = (e: ReactPointerEvent) => (e.pointerType || 'mouse') as PointerKind;

  function runScript(s: Script) {
    for (const [name, options] of [
      ['Bản gốc', LEGACY_OPTIONS],
      ['Bản mới', FRESH_OPTIONS],
    ] as Array<[string, HoverMenuOptions]>) {
      const clock = fakeClock();
      const notes: string[] = [];
      const m = new HoverMenu({ ...options, ...clock }, (e) => notes.push(describe(e)));
      s.play(m, clock.advance);
      add(`${name}, ${s.label}: ${notes.join(' → ')}. Cuối cùng menu ${m.open ? 'đang mở' : 'đang đóng'}.`, name === 'Bản gốc' ? 'warn' : 'ok');
    }
  }

  return (
    <div className='page'>
      <p className='hint'>
        Rê chuột vào nút "⋯" để mở menu, rồi thử bấm nút ngay lập tức, hoặc đi chậm qua khe giữa nút và menu. Đổi giữa hai bản để so. Ba nút
        kịch bản bên dưới chạy cùng một chuỗi thao tác trên cả hai bản với đồng hồ giả.
      </p>
      <div className='toolbar'>
        <button className={`btn${!fresh ? ' active' : ''}`} onClick={() => setFresh(false)}>
          Bản gốc
        </button>
        <button className={`btn${fresh ? ' active' : ''}`} onClick={() => setFresh(true)}>
          Bản mới
        </button>
      </div>
      <div style={{ position: 'relative', height: 150 }}>
        <button
          className='btn'
          data-zone='trigger'
          onPointerEnter={(e) => menu.current?.enter('trigger', kind(e))}
          onPointerLeave={(e) => menu.current?.leave('trigger', zoneOf(e.relatedTarget))}
          onClick={() => {
            menu.current?.click('trigger');
            setOpen(menu.current?.open ?? false);
          }}
        >
          ⋯ Tuỳ chọn
        </button>
        {open ? (
          <div
            data-zone='menu'
            role='menu'
            onPointerEnter={(e) => menu.current?.enter('menu', kind(e))}
            onPointerLeave={(e) => menu.current?.leave('menu', zoneOf(e.relatedTarget))}
            style={{ position: 'absolute', top: 44, left: 0, border: '1px solid #475569', borderRadius: 6, padding: 4, background: 'var(--panel, #1e293b)' }}
          >
            {ITEMS.map((it) => (
              <button key={it} role='menuitem' className='btn' style={{ display: 'block', width: '100%' }} onClick={() => menu.current?.click('menu', it)}>
                {it}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className='toolbar'>
        {SCRIPTS.map((s) => (
          <button key={s.label} className='btn' onClick={() => runScript(s)}>
            {s.label}
          </button>
        ))}
        <button className='btn' onClick={() => (clear(), setSwallowed(0), setLeaveCloses(0), setPicked(null))}>
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='Click bị nuốt' value={swallowed} />
        <Stat label='Lần đóng do rời chuột' value={leaveCloses} />
        <Stat label='Mục vừa chọn' value={picked ?? '(chưa)'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
