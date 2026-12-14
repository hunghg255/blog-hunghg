import { useState } from 'react';
import { clickItem, legacyClickItem, legacyGetSelection, legacySetValue, roleFor, selectionOf, setValue } from '../lib/selectableMenu';
import type { LegacyItem, MenuItem, Mode } from '../lib/selectableMenu';
import { Log, Stat, useLog } from './shared';

const SETS: Record<Mode, { title: string; items: MenuItem<string>[]; initial: string[] }> = {
  single: {
    title: 'Sắp xếp bình luận (chọn một)',
    items: [
      { value: 'relevant', label: 'Phù hợp nhất' },
      { value: 'newest', label: 'Mới nhất' },
      { value: 'all', label: 'Tất cả (đang khoá)', disabled: true },
    ],
    initial: ['relevant'],
  },
  multiple: {
    title: 'Lọc bài viết (chọn nhiều)',
    items: [
      { value: 'photo', label: 'Ảnh' },
      { value: 'video', label: 'Video' },
      { value: 'link', label: 'Liên kết' },
      { value: 'pinned', label: 'Bài ghim (khoá, quản trị viên bật)', disabled: true },
    ],
    initial: ['photo', 'pinned'],
  },
};

const toLegacy = (mode: Mode): LegacyItem<string>[] => SETS[mode].items.map((it) => ({ ...it, selected: SETS[mode].initial.includes(it.value) }));

export default function SelectableMenuDemo() {
  const { lines, add, clear } = useLog();
  const [mode, setMode] = useState<Mode>('multiple');
  const [legacy, setLegacy] = useState(() => toLegacy('multiple'));
  const [fresh, setFresh] = useState<string[]>(SETS.multiple.initial);
  const [events, setEvents] = useState({ oldChange: 0, newChange: 0, oldClose: 0, newClose: 0 });
  const set = SETS[mode];

  function switchMode(m: Mode) {
    setMode(m);
    setLegacy(toLegacy(m));
    setFresh(SETS[m].initial);
    setEvents({ oldChange: 0, newChange: 0, oldClose: 0, newClose: 0 });
    clear();
  }

  function click(value: string) {
    const copy = legacy.map((it) => ({ ...it }));
    const a = legacyClickItem(copy, value, mode === 'multiple');
    const b = clickItem(set.items, fresh, value, mode, {
      beforeChange: mode === 'single' ? undefined : (next) => next.length > 0,
    });
    setLegacy(copy);
    setFresh(b.selected);
    setEvents((e) => ({
      oldChange: e.oldChange + a.changeEvents,
      newChange: e.newChange + (b.changed ? 1 : 0),
      oldClose: e.oldClose + (a.closed ? 1 : 0),
      newClose: e.newClose + (b.close ? 1 : 0),
    }));
    const label = set.items.find((it) => it.value === value)?.label;
    add(`Bấm "${label}"`, 'muted');
    add(`Bản gốc: ${a.changeEvents} sự kiện change${a.closed ? ', đóng menu' : ''}`, a.closed && b.rejected ? 'err' : 'warn');
    add(`Bản mới: ${b.rejected ? `từ chối (${b.rejected === 'disabled' ? 'mục bị khoá' : 'phải giữ ít nhất một mục'})` : b.changed ? '1 sự kiện change' : 'không đổi'}${b.close ? ', đóng menu' : ''}`, 'ok');
  }

  function programmatic() {
    const wanted = mode === 'single' ? 'all' : ['video', 'link'];
    const copy = legacy.map((it) => ({ ...it }));
    legacySetValue(copy, wanted as string | string[]);
    const r = setValue(set.items, fresh, wanted, mode);
    setLegacy(copy);
    setFresh(r.selected);
    setEvents((e) => ({ ...e, oldChange: e.oldChange + 1, newChange: e.newChange + (r.changed ? 1 : 0) }));
    add(`setValue(${JSON.stringify(wanted)})`, 'muted');
    add(`Bản gốc: luôn phát change; giờ chọn ${copy.filter((it) => it.selected).map((it) => it.label).join(', ') || '(không gì)'}`, 'warn');
    add(`Bản mới: ${r.changed ? 'phát change' : 'không đổi, không phát'}; bỏ qua ${r.ignored.length ? r.ignored.join(', ') : '(không)'}`, 'ok');
  }

  const legacyPicked = legacyGetSelection(legacy, mode === 'multiple');
  const shape = Array.isArray(legacyPicked) ? 'mảng' : legacyPicked === undefined ? 'undefined' : 'object';

  return (
    <div className='page'>
      <p className='hint'>
        Cùng một menu, hai bản chạy song song. Thử bấm mục đang khoá, bỏ chọn mục cuối cùng ở chế độ chọn nhiều, và gọi setValue từ code. Cột
        trái là trạng thái bản gốc, cột phải là bản mới.
      </p>
      <div className='toolbar'>
        <button className={`btn${mode === 'single' ? ' active' : ''}`} onClick={() => switchMode('single')}>
          Chọn một
        </button>
        <button className={`btn${mode === 'multiple' ? ' active' : ''}`} onClick={() => switchMode('multiple')}>
          Chọn nhiều
        </button>
        <button className='btn' onClick={programmatic}>
          {mode === 'single' ? 'setValue("all") từ code' : 'setValue(["video", "link"]) từ code'}
        </button>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {[
          { name: 'Bản gốc (role menuitemcheckbox cho cả hai chế độ)', picked: (v: string) => legacy.find((it) => it.value === v)?.selected ?? false, role: 'menuitemcheckbox' },
          { name: `Bản mới (role ${roleFor(mode)})`, picked: (v: string) => fresh.includes(v), role: roleFor(mode) },
        ].map((col) => (
          <div key={col.name} role='menu' aria-label={set.title} style={{ flex: 1, minWidth: 220 }}>
            <div className='muted' style={{ marginBottom: 6 }}>
              {col.name}
            </div>
            {set.items.map((it) => (
              <button
                key={it.value}
                role={col.role}
                aria-checked={col.picked(it.value)}
                aria-disabled={it.disabled || undefined}
                className={`btn${col.picked(it.value) ? ' active' : ''}`}
                style={{ display: 'block', width: '100%', textAlign: 'left', opacity: it.disabled ? 0.6 : 1 }}
                onClick={() => click(it.value)}
              >
                {col.picked(it.value) ? '✓ ' : '  '}
                {it.label}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Sự kiện change (gốc / mới)' value={`${events.oldChange} / ${events.newChange}`} />
        <Stat label='Lần đóng menu (gốc / mới)' value={`${events.oldClose} / ${events.newClose}`} />
        <Stat label='getSelection() bản gốc trả' value={shape} />
        <Stat label='Bản mới đang chọn' value={selectionOf(set.items, fresh).map((it) => it.label).join(', ') || '(không gì)'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
