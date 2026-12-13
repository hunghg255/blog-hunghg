import { useMemo, useRef, useState } from 'react';
import { cleanupKeeping, createStorageAccess, listKeys, removeListed, repairStorage, setItemGuarded, sizeReport, type AccessResult, type Mode, type StorageName } from '../lib/webStorage';
import { Log, Stat, useLog } from './shared';
import './WebStorageDemo.css';

/** Storage giả trong bộ nhớ: có hạn mức, có thể bật "ghi là lỗi" như chế độ riêng tư của Safari cũ. */
class FakeStorage {
  #m = new Map<string, string>();
  quota = 600;
  failWrites = false;
  get length() {
    return this.#m.size;
  }
  key(i: number) {
    return [...this.#m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.#m.has(k) ? (this.#m.get(k) as string) : null;
  }
  setItem(k: string, v: string) {
    const err = (msg: string) => Object.assign(new Error(msg), { name: 'QuotaExceededError' });
    if (this.failWrites) throw err('ghi bị tắt');
    let used = 0;
    for (const [a, b] of this.#m) if (a !== k) used += a.length + b.length;
    if (used + k.length + String(v).length > this.quota) throw err('hết hạn mức');
    this.#m.set(k, String(v));
  }
  removeItem(k: string) {
    this.#m.delete(k);
  }
  clear() {
    this.#m.clear();
  }
  used() {
    let n = 0;
    for (const [a, b] of this.#m) n += a.length + b.length;
    return n;
  }
}

/** Bản sao hành vi Facebook: hai cách lấy nhưng chung một bộ nhớ, và null cũng được nhớ. */
function fbLikeAccess(host: { allowed(): boolean; get(n: StorageName): Storage | null; probe(s: Storage): boolean }) {
  const shared: Partial<Record<StorageName, Storage | null>> = {};
  const get = (name: StorageName, mode: Mode): AccessResult => {
    if (!host.allowed()) return { storage: null, reason: 'consent' };
    if (!(name in shared)) {
      let s: Storage | null = null;
      try {
        s = host.get(name);
        if (s && mode === 'write' && !host.probe(s)) s = null;
      } catch {
        s = null;
      }
      shared[name] = s;
    }
    return { storage: shared[name] ?? null };
  };
  return { get, reset: () => Object.keys(shared).forEach((k) => delete shared[k as StorageName]) };
}

const REASON: Record<NonNullable<AccessResult['reason']>, string> = {
  consent: 'chưa đồng ý cookie',
  'access-threw': 'truy cập ném SecurityError',
  missing: 'không có object',
  'probe-threw': 'ghi thử bị lỗi',
};

export default function WebStorageDemo() {
  const storeRef = useRef(new FakeStorage());
  const [consent, setConsent] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [failWrites, setFailWrites] = useState(false);
  const [quota, setQuota] = useState(600);
  const [fbMode, setFbMode] = useState(false);
  const [, setTick] = useState(0);
  const { lines, add, clear } = useLog(30);
  const env = useRef({ consent, blocked });
  env.current = { consent, blocked };
  storeRef.current.failWrites = failWrites;
  storeRef.current.quota = quota;
  const rerender = () => setTick((t) => t + 1);

  const accessors = useMemo(() => {
    const getStore = (n: StorageName) => {
      if (env.current.blocked) throw Object.assign(new Error('blocked'), { name: 'SecurityError' });
      return n === 'localStorage' ? (storeRef.current as unknown as Storage) : null;
    };
    const ours = createStorageAccess({ allowed: () => env.current.consent, get: getStore });
    const fb = fbLikeAccess({
      allowed: () => env.current.consent,
      get: getStore,
      probe: (s) => {
        try {
          s.setItem('__test__', '');
          s.removeItem('__test__');
          return true;
        } catch {
          return false;
        }
      },
    });
    return { ours, fb };
  }, []);

  const access = (mode: Mode) => {
    const r = fbMode ? accessors.fb.get('localStorage', mode) : accessors.ours.get('localStorage', mode);
    if (r.storage) add(`Lấy để ${mode === 'read' ? 'đọc' : 'ghi'}: dùng được`, 'ok');
    else add(`Lấy để ${mode === 'read' ? 'đọc' : 'ghi'}: null${r.reason ? ` (${REASON[r.reason]})` : ' (đã nhớ null từ lần trước)'}`, 'err');
    return r.storage;
  };

  const write = (size: number) => {
    const s = access('write');
    if (!s) return;
    const key = `draft:${Math.random().toString(36).slice(2, 6)}`;
    const err = setItemGuarded(s, key, 'x'.repeat(size), 4);
    if (err) add(err.message, 'err');
    else add(`Ghi ${key} (${size} ký tự)`, 'ok');
    rerender();
  };

  const poison = () => {
    const s = storeRef.current;
    try {
      s.failWrites = false;
      s.setItem('getItem', 'ghi nhầm');
    } catch {
      /* đầy thì thôi */
    }
    s.failWrites = failWrites;
    (s as unknown as Record<string, unknown>).getItem = 'ghi nhầm';
    add('Mô phỏng engine cũ: key "getItem" che mất method, gọi storage.getItem() sẽ lỗi', 'warn');
    rerender();
  };

  const tryRead = () => {
    const s = access('read');
    if (!s) return;
    try {
      s.getItem('draft');
      add('Đọc thử getItem(): chạy bình thường', 'ok');
    } catch (e) {
      add(`Đọc thử getItem(): ${(e as Error).message}`, 'err');
    }
  };

  const repair = () => {
    const r = repairStorage(storeRef.current as unknown as Storage, true);
    add(`Sửa: gỡ che ${r.repaired.join(', ') || 'không có'}; xoá key trùng tên method ${r.hiddenKeys.join(', ') || 'không có'}`, 'ok');
    rerender();
  };

  const askServer = () => {
    const s = storeRef.current as unknown as Storage;
    const report = sizeReport(s);
    // "Máy chủ" giả: xoá các bản nháp dài hơn 150 ký tự.
    const victims = Object.entries(report)
      .filter(([k, n]) => k.startsWith('draft:') && n > 150)
      .map(([k]) => k);
    const removed = removeListed(s, victims);
    add(`Gửi báo cáo ${Object.keys(report).length} key; máy chủ bảo xoá ${removed.join(', ') || 'không key nào'}`, 'ok');
    rerender();
  };

  const logout = () => {
    const s = storeRef.current as unknown as Storage;
    const removed = cleanupKeeping(s, [/^pref:/]);
    add(`Đăng xuất: giữ key pref:*, xoá ${removed.length} key`, 'ok');
    rerender();
  };

  const keys = listKeys(storeRef.current as unknown as Storage);
  const used = storeRef.current.used();

  return (
    <div className='page wsd-demo'>
      <h1>Lấy localStorage cho chắc</h1>
      <p className='hint'>
        Storage ở đây là bản giả trong bộ nhớ, để bật được các tình huống khó tạo trên trình duyệt thật. Thử tắt "ghi được", bấm "Lấy để ghi" rồi
        "Lấy để đọc": bật cách nhớ kiểu Facebook thì lần đọc cũng nhận null.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Đã đồng ý cookie
        </label>
        <label className='switch'>
          <input type='checkbox' checked={blocked} onChange={(e) => setBlocked(e.target.checked)} /> Truy cập ném lỗi
        </label>
        <label className='switch'>
          <input type='checkbox' checked={!failWrites} onChange={(e) => setFailWrites(!e.target.checked)} /> Ghi được
        </label>
        <label className='switch'>
          <input
            type='checkbox'
            checked={fbMode}
            onChange={(e) => {
              setFbMode(e.target.checked);
              accessors.ours.reset();
              accessors.fb.reset();
              add(e.target.checked ? 'Đổi sang cách nhớ kiểu Facebook (chung một chỗ)' : 'Đổi sang cách nhớ riêng theo đọc/ghi');
            }}
          />{' '}
          Nhớ kiểu Facebook
        </label>
        <label>
          Hạn mức{' '}
          <select value={quota} onChange={(e) => setQuota(Number(e.target.value))}>
            {[300, 600, 1200].map((q) => (
              <option key={q} value={q}>
                {q} ký tự
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => access('read')}>
          Lấy để đọc
        </button>
        <button className='btn' onClick={() => access('write')}>
          Lấy để ghi
        </button>
        <button className='btn primary' onClick={() => write(80)}>
          Ghi 80 ký tự
        </button>
        <button className='btn' onClick={() => write(250)}>
          Ghi 250 ký tự
        </button>
        <button className='btn' onClick={tryRead}>
          Đọc thử
        </button>
        <button className='btn' onClick={poison}>
          Ghi nhầm key "getItem"
        </button>
        <button className='btn' onClick={repair}>
          Sửa storage
        </button>
        <button
          className='btn'
          onClick={() => {
            const err = setItemGuarded(access('write'), 'pref:volume', '0.8');
            if (err) add(err.message, 'err');
            else add('Ghi pref:volume (không gắn với tài khoản)', 'ok');
            rerender();
          }}
        >
          Ghi pref:volume
        </button>
        <button className='btn' onClick={askServer}>
          Hỏi máy chủ nên xoá gì
        </button>
        <button className='btn' onClick={logout}>
          Đăng xuất
        </button>
        <button
          className='btn'
          onClick={() => {
            accessors.ours.reset();
            accessors.fb.reset();
            add('Quên kết quả đã nhớ');
          }}
        >
          Quên kết quả
        </button>
        <button
          className='btn'
          onClick={() => {
            const s = storeRef.current;
            delete (s as unknown as Record<string, unknown>).getItem;
            s.clear();
            clear();
            rerender();
          }}
        >
          Xoá hết
        </button>
      </div>
      <div className='stats'>
        <Stat label='ký tự đã dùng' value={`${used}/${quota}`} />
        <Stat label='số key' value={keys.length} />
      </div>
      <div className='wsd-bar' aria-hidden>
        <span style={{ width: `${Math.min(100, (used / quota) * 100)}%` }} />
      </div>
      <table className='wsd-table'>
        <thead>
          <tr>
            <th>Key</th>
            <th>Ký tự (key + giá trị)</th>
          </tr>
        </thead>
        <tbody>
          {keys.length === 0 && (
            <tr>
              <td colSpan={2} className='muted'>
                Chưa có gì
              </td>
            </tr>
          )}
          {keys.map((k) => (
            <tr key={k.key}>
              <td>
                <code>{k.key}</code>
              </td>
              <td>{k.chars}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Log lines={lines} />
    </div>
  );
}
