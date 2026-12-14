import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createMemoryStorage, createStoredSlot, readJSON, writeJSON, type QuotaPolicy, type StorageLike } from '../lib/storedState';
import { Log, Stat, useLog } from './shared';

const MAX = 160;
function seed(s: StorageLike) {
  s.clear();
  s.setItem('draft:A', JSON.stringify('Nháp của A'));
  s.setItem('draft:B', JSON.stringify('Nháp của B'));
  s.setItem('settings:theme', JSON.stringify('dark'));
}

// Viết lại cách hook gốc làm: useState chỉ đọc storage lúc mount, ghi trong cleanup của effect khi có cờ "đã sửa".
function useLegacyStored(storage: StorageLike, key: string, fallback: string) {
  const [value, setValue] = useState(() => readJSON(storage, key, fallback));
  const latest = useRef(value);
  const dirty = useRef(false);
  useEffect(() => {
    const save = (v: string) => {
      if (!dirty.current) return;
      if (writeJSON(storage, key, v, { policy: 'clear-all' }) === 'ok') dirty.current = false;
    };
    save(value);
    return () => save(latest.current);
  }, [key, storage, value]);
  const set = useCallback((v: string) => {
    latest.current = v;
    dirty.current = true;
    setValue(v);
  }, []);
  return [value, set] as const;
}

function useFixedStored(storage: StorageLike, key: string, fallback: string, epoch: number) {
  // Mỗi khoá một slot, nên đổi khoá là đọc lại giá trị của khoá mới.
  const slot = useMemo(
    () => createStoredSlot(storage, key, fallback, { policy: 'evict-prefix', prefix: 'draft:' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storage, key, fallback, epoch],
  );
  const value = useSyncExternalStore(slot.subscribe, slot.get, slot.get);
  return [value, (v: string) => void slot.set(v)] as const;
}

export default function StoredStateDemo() {
  const { lines, add, clear } = useLog(30);
  const storage = useRef<StorageLike | null>(null);
  if (!storage.current) {
    storage.current = createMemoryStorage(MAX);
    seed(storage.current);
  }
  const s = storage.current;
  const [user, setUser] = useState<'A' | 'B'>('A');
  const [fixed, setFixed] = useState(false);
  const [policy, setPolicy] = useState<QuotaPolicy>('clear-all');
  const [, force] = useState(0);
  const legacy = useLegacyStored(s, `draft:${user}`, '');
  const good = useFixedStored(s, `draft:${user}`, '', Number(fixed));
  const [value, set] = fixed ? good : legacy;
  const keys = Array.from({ length: s.length }, (_, i) => s.key(i)!);
  const used = keys.reduce((n, k) => n + k.length + (s.getItem(k)?.length ?? 0), 0);
  const refresh = () => force((n) => n + 1);

  return (
    <div className='page'>
      <p className='hint'>
        Ô soạn bài lưu nháp theo người dùng, khoá draft:A và draft:B. Storage giả chỉ chứa {MAX} ký tự. Đổi người dùng rồi xem ô có đọc lại nháp của khoá mới
        không.
      </p>
      <div className='toolbar'>
        <button className={'btn' + (!fixed ? ' active' : '')} onClick={() => setFixed(false)}>
          Hook kiểu gốc
        </button>
        <button className={'btn' + (fixed ? ' active' : '')} onClick={() => setFixed(true)}>
          Slot mỗi khoá (bản sửa)
        </button>
        {(['A', 'B'] as const).map((u) => (
          <button
            key={u}
            className={'btn' + (user === u ? ' active' : '')}
            onClick={() => {
              setUser(u);
              add(`đổi sang người dùng ${u}, storage có "${readJSON(s, 'draft:' + u, '')}"`, 'muted');
            }}
          >
            Người dùng {u}
          </button>
        ))}
      </div>
      <div className='card'>
        <textarea
          value={value}
          rows={2}
          style={{ width: '100%' }}
          aria-label='Bản nháp'
          onChange={(e) => {
            set(e.target.value);
            setTimeout(refresh, 0);
          }}
        />
        <div className='muted'>Ô đang hiện: "{value}"</div>
      </div>
      <div className='toolbar'>
        {(['clear-all', 'evict-prefix', 'drop'] as QuotaPolicy[]).map((p) => (
          <button key={p} className={'btn' + (policy === p ? ' active' : '')} onClick={() => setPolicy(p)}>
            {p === 'clear-all' ? 'Đầy thì xoá hết (gốc)' : p === 'evict-prefix' ? 'Đầy thì xoá nháp khác' : 'Đầy thì bỏ qua'}
          </button>
        ))}
        <button
          className='btn'
          onClick={() => {
            const r = writeJSON(s, 'draft:big', 'x'.repeat(110), { policy, prefix: 'draft:', onEvict: (k) => add(`xoá ${k.join(', ')}`, 'warn') });
            add(`ghi bản nháp 110 ký tự: ${r}`, r === 'ok' ? 'ok' : 'err');
            refresh();
          }}
        >
          Ghi bản nháp lớn
        </button>
        <button
          className='btn'
          onClick={() => {
            seed(s);
            clear();
            refresh();
          }}
        >
          Đặt lại storage
        </button>
      </div>
      <div className='stats'>
        <Stat label='Khoá trong storage' value={keys.length} />
        <Stat label='Ký tự đã dùng' value={`${used}/${MAX}`} />
        <Stat label='settings:theme' value={s.getItem('settings:theme') ?? '(mất)'} />
      </div>
      <div className='muted'>{keys.map((k) => `${k} = ${s.getItem(k)}`).join(' · ') || '(storage trống)'}</div>
      <Log lines={lines} />
    </div>
  );
}
