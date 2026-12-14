import { useRef, useState } from 'react';
import { duplicateCount, legacyRecord, memoryJar, parseHistory, recentFirst, recordLocale } from '../lib/localeHistory';
import { Log, Stat, useLog } from './shared';

const LANGS: Array<[string, string]> = [
  ['vi_VN', 'Tiếng Việt'],
  ['en_US', 'English (US)'],
  ['ja_JP', '日本語'],
  ['fr_FR', 'Français'],
  ['th_TH', 'ภาษาไทย'],
  ['ko_KR', '한국어'],
];
const nameOf = (tag: string) => LANGS.find(([t]) => t === tag)?.[1] ?? tag;

export default function LocaleHistoryDemo() {
  const { lines, add, clear } = useLog();
  const legacyJar = useRef(memoryJar());
  const freshJar = useRef(memoryJar());
  const [, force] = useState(0);
  const [switches, setSwitches] = useState(0);
  const refresh = () => force((n) => n + 1);

  function pick(tag: string, quiet = false) {
    const a = legacyRecord(legacyJar.current, tag);
    const b = recordLocale(freshJar.current, tag);
    setSwitches((n) => n + 1);
    if (!quiet) {
      add(`Chọn ${nameOf(tag)}`, 'muted');
      if (!a.saved) add('Bản gốc: trình duyệt từ chối cookie quá 4096 byte, lịch sử đứng yên từ đây', 'err');
      if (b.dropped.length) add(`Bản mới bỏ mảnh sai dạng: ${b.dropped.join(', ')}`, 'warn');
    }
    return a.saved;
  }

  function burst(n: number) {
    let firstReject = -1;
    for (let i = 0; i < n; i++) {
      const ok = pick(i % 2 ? 'en_US' : 'vi_VN', true);
      if (!ok && firstReject < 0) firstReject = i + 1;
    }
    add(`Đổi qua lại Tiếng Việt / English ${n} lần`, 'muted');
    if (firstReject > 0) add(`Bản gốc: cookie bị từ chối từ lần thứ ${firstReject} của đợt này, mọi lần chọn sau không được ghi`, 'err');
    refresh();
  }

  function tamper() {
    const bad = 'vi_VN,,en_US,<img src=x>,ja_JP';
    legacyJar.current.set('lh', bad);
    freshJar.current.set('lh', bad);
    add(`Ghi tay cookie lh = "${bad}"`, 'warn');
    refresh();
  }

  function reset() {
    legacyJar.current = memoryJar();
    freshJar.current = memoryJar();
    setSwitches(0);
    clear();
  }

  const oldRaw = legacyJar.current.get('lh');
  const newRaw = freshJar.current.get('lh');
  const oldShown = recentFirst(parseHistory(oldRaw).list);
  const newShown = recentFirst(parseHistory(newRaw).list);
  const bytes = (s: string | null) => (s ? new TextEncoder().encode(s).length : 0);
  const preview = (s: string | null) => (s == null ? '(chưa có)' : s.length > 90 ? `${s.slice(0, 90)}… (${s.split(',').length} mục)` : s);

  return (
    <div className='page'>
      <p className='hint'>
        Mỗi lần chọn ngôn ngữ, trang ghi thêm vào cookie <code>lh</code>. Bấm vài ngôn ngữ, rồi thử "đổi qua lại 700 lần" để thấy bản gốc
        phình tới giới hạn 4096 byte và đứng yên.
      </p>
      <div className='toolbar'>
        {LANGS.map(([tag, label]) => (
          <button key={tag} className='btn' onClick={() => (pick(tag), refresh())}>
            {label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => burst(10)}>
          Đổi qua lại 10 lần
        </button>
        <button className='btn' onClick={() => burst(700)}>
          Đổi qua lại 700 lần
        </button>
        <button className='btn' onClick={tamper}>
          Cookie bị sửa tay
        </button>
        <button className='btn' onClick={reset}>
          Xoá cookie và log
        </button>
      </div>
      <div className='log'>
        <div className={duplicateCount(oldRaw) ? 'warn' : 'ok'}>Bản gốc: lh = {preview(oldRaw)}</div>
        <div className='ok'>Bản mới: lh = {preview(newRaw)}</div>
        <div className='muted'>Gần đây (bản gốc, đọc lại bằng bộ lọc mới): {oldShown.map(nameOf).join(' · ') || '(trống)'}</div>
        <div className='muted'>Gần đây (bản mới): {newShown.map(nameOf).join(' · ') || '(trống)'}</div>
      </div>
      <div className='stats'>
        <Stat label='Lần chọn' value={switches} />
        <Stat label='Byte cookie (gốc / mới)' value={`${bytes(oldRaw)} / ${bytes(newRaw)}`} />
        <Stat label='Mục trùng trong cookie gốc' value={duplicateCount(oldRaw)} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
