import { useState } from 'react';
import { deepFreeze, emptyReport, legacyDeepFreeze, legacySetDeep, setDeep } from '../lib/deepFreeze';
import { Log, Stat, useLog } from './shared';

type Sample = { label: string; make: () => Record<string, unknown> };

const SAMPLES: Sample[] = [
  {
    label: 'State thường',
    make: () => ({ user: { name: 'An', prefs: { theme: 'dark' } }, items: [1, 2, 3] }),
  },
  {
    label: 'Có vòng: user.team.owner = user',
    make: () => {
      const user: Record<string, unknown> = { name: 'An' };
      user.team = { name: 'Web', owner: user };
      return { user };
    },
  },
  {
    label: 'Có ảnh Uint8Array',
    make: () => ({ avatar: { width: 2, pixels: new Uint8Array([255, 0, 0, 255]) } }),
  },
  {
    label: 'Có Map và Date',
    make: () => ({ cache: new Map([['a', 1]]), savedAt: new Date(0) }),
  },
];

const STATE = deepFreeze({
  user: { name: 'An', prefs: { theme: 'dark', size: 14 } },
  feed: { items: [101, 102], cursor: 'c2' },
});

const PATCHES: { label: string; patch: Record<string, unknown> }[] = [
  { label: 'theme = dark (như cũ)', patch: { user: { prefs: { theme: 'dark' } } } },
  { label: 'size = 16', patch: { user: { prefs: { size: 16 } } } },
  { label: 'Thay items bằng [103]', patch: { feed: { items: [103] } } },
];

export default function DeepFreezeDemo() {
  const { lines, add, clear } = useLog();
  const [sample, setSample] = useState(0);
  const [lastPatch, setLastPatch] = useState<string>('–');
  const [shared, setShared] = useState<string>('–');

  const freeze = (legacy: boolean) => {
    const s = SAMPLES[sample];
    const obj = s.make();
    if (legacy) {
      const counter = { frozen: 0 };
      try {
        legacyDeepFreeze(obj, counter);
        add(`Bản gốc, "${s.label}": xong, freeze ${counter.frozen} object`, 'ok');
      } catch (e) {
        const err = e as Error;
        add(`Bản gốc, "${s.label}": ${err.name}: ${err.message}`, 'err');
      }
    } else {
      const r = emptyReport();
      deepFreeze(obj, r);
      add(`Bản mới, "${s.label}": freeze ${r.frozen} object`, 'ok');
      for (const sk of r.skipped) add(`  bỏ qua ${sk.path}: ${sk.reason}`, 'warn');
      for (const p of r.revisited) add(`  ${p} trỏ lại object đã thăm, không đi tiếp`, 'muted');
    }
    try {
      (obj as { probe?: number }).probe = 1;
      add('  Ghi obj.probe = 1: không lỗi, object chưa bị khoá', 'warn');
    } catch {
      add('  Ghi obj.probe = 1: TypeError, object đã khoá', 'muted');
    }
  };

  const patch = (p: (typeof PATCHES)[number]) => {
    const r = setDeep(STATE, p.patch);
    setLastPatch(r.created.length ? r.created.join(', ') : 'không tạo object nào');
    const v = r.value as typeof STATE;
    setShared(
      [
        v === STATE ? 'gốc ===' : 'gốc mới',
        v.user === STATE.user ? 'user ===' : 'user mới',
        v.feed === STATE.feed ? 'feed ===' : 'feed mới',
      ].join(', '),
    );
    add(`setDeep ${p.label}: tạo mới ${r.created.length} object`, r.created.length ? 'ok' : 'muted');
    try {
      const old = legacySetDeep(STATE, p.patch) as typeof STATE;
      add(
        `  bản gốc: gốc ${old === STATE ? '===' : 'mới'}, user ${old.user === STATE.user ? '===' : 'mới'}, feed ${old.feed === STATE.feed ? '===' : 'mới'}`,
        'muted',
      );
    } catch (e) {
      add(`  bản gốc: ${(e as Error).message}`, 'err');
    }
  };

  return (
    <div className='page'>
      <p className='hint'>
        Chọn một state mẫu rồi đóng băng sâu bằng bản gốc hoặc bản mới. Phía dưới, mỗi nút áp một bản vá lên state đã đóng
        băng và cho biết nhánh nào được dùng chung (===) với bản cũ.
      </p>
      <div className='toolbar'>
        {SAMPLES.map((s, i) => (
          <button key={s.label} className={'btn' + (i === sample ? ' active' : '')} onClick={() => setSample(i)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => freeze(false)}>
          Đóng băng (bản mới)
        </button>
        <button className='btn' onClick={() => freeze(true)}>
          Đóng băng (bản gốc)
        </button>
      </div>
      <div className='toolbar'>
        {PATCHES.map((p) => (
          <button key={p.label} className='btn' onClick={() => patch(p)}>
            setDeep: {p.label}
          </button>
        ))}
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='Object tạo mới' value={lastPatch} />
        <Stat label='Dùng chung' value={shared} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
