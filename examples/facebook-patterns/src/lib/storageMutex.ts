/**
 * Khoá giữa các tab bằng localStorage, viết lại từ WebStorageMutex của Facebook.
 *
 * Giá trị khoá: "pageID:hạn" trong key `mutex_<tên>`.
 * lock(onAcquired, onBusy, ttl):
 *   1. Đọc khoá. Nếu chưa ai giữ, hết hạn, hoặc chính mình giữ → ghi "tôi:bây giờ+ttl".
 *   2. setTimeout(0), đọc lại. Nếu người giữ là mình → onAcquired, không thì onBusy.
 * Bước 2 là cách "bắt tay" rẻ: nếu tab khác ghi đè ngay sau mình, lần đọc lại sẽ thấy và lùi.
 * Nó không chặt: nếu lần ghi của tab kia tới SAU lần đọc lại của mình, cả hai đều tưởng mình giữ khoá.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface MutexDeps {
  storage: StorageLike | null;
  pageId: string;
  now?: () => number;
  defer?: (cb: () => void) => unknown;
  cancel?: (id: unknown) => void;
}

export class StorageMutex {
  readonly name: string;
  private readonly deps: Required<Omit<MutexDeps, 'storage'>> & { storage: StorageLike | null };
  private pending: unknown = null;

  constructor(name: string, deps: MutexDeps) {
    this.name = name;
    this.deps = {
      storage: deps.storage,
      pageId: deps.pageId,
      now: deps.now ?? Date.now,
      defer: deps.defer ?? ((cb) => setTimeout(cb, 0)),
      cancel: deps.cancel ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>)),
    };
  }

  private get key() {
    return `mutex_${this.name}`;
  }

  /** Người đang giữ khoá còn hạn, hoặc null. Không có storage thì coi như mình giữ (như bản gốc). */
  owner(): string | null {
    const { storage, pageId, now } = this.deps;
    if (!storage) return pageId;
    const [id, until] = (storage.getItem(this.key) ?? '').split(':');
    return until && parseInt(until, 10) >= now() ? id : null;
  }

  hasLock(): boolean {
    return this.owner() === this.deps.pageId;
  }

  private write(ttlMs: number) {
    const { storage, pageId, now } = this.deps;
    if (!storage) return;
    try {
      storage.setItem(this.key, `${pageId}:${now() + ttlMs}`);
    } catch {
      /* hết quota, chế độ riêng tư: bỏ qua như setItemGuarded */
    }
  }

  lock(onAcquired?: (m: StorageMutex) => void, onBusy?: (m: StorageMutex) => void, ttlMs = 1000) {
    if (this.pending != null) this.deps.cancel(this.pending);
    const current = this.owner();
    if (current === null || current === this.deps.pageId) this.write(ttlMs);
    this.pending = this.deps.defer(() => {
      this.pending = null;
      const cb = this.hasLock() ? onAcquired : onBusy;
      cb?.(this);
    });
  }

  unlock() {
    if (this.pending != null) this.deps.cancel(this.pending);
    this.pending = null;
    const { storage } = this.deps;
    if (storage && this.hasLock()) storage.removeItem(this.key);
  }
}

/* ---------------- Mô phỏng nhiều tab cho demo ---------------- */

export interface SimEvent {
  t: number;
  tab: string;
  text: string;
  tone?: 'ok' | 'warn' | 'err' | 'muted';
}

/**
 * Một "đĩa" localStorage dùng chung và một đồng hồ ảo. Mỗi tab có độ trễ ghi riêng:
 * tab tự thấy ngay giá trị mình ghi, tab khác thấy sau `writeDelay` ms ảo.
 * Đây là mô hình đơn giản của việc localStorage giữa các tiến trình không đồng bộ tức thì.
 */
export function createSimulation() {
  let now = 0;
  const shared = new Map<string, string>();
  const queue: { at: number; seq: number; run: () => void }[] = [];
  let seq = 0;
  const log: SimEvent[] = [];

  function at(delay: number, run: () => void) {
    queue.push({ at: now + delay, seq: seq++, run });
    return seq - 1;
  }
  function cancel(id: number) {
    const i = queue.findIndex((q) => q.seq === id);
    if (i >= 0) queue.splice(i, 1);
  }

  function tabStorage(tab: string, writeDelay: number): StorageLike {
    const local = new Map<string, string | null>(); // ghi của chính tab, chưa lan ra
    return {
      getItem(k) {
        return local.has(k) ? local.get(k)! : (shared.get(k) ?? null);
      },
      setItem(k, v) {
        local.set(k, v);
        log.push({ t: now, tab, text: `ghi ${v}` , tone: 'muted' });
        at(writeDelay, () => {
          shared.set(k, v);
          if (local.get(k) === v) local.delete(k);
          log.push({ t: now, tab, text: `giá trị ${v} đã tới các tab khác`, tone: 'muted' });
        });
      },
      removeItem(k) {
        local.set(k, null);
        at(writeDelay, () => {
          shared.delete(k);
          if (local.get(k) === null) local.delete(k);
        });
      },
    };
  }

  function makeTab(tab: string, writeDelay: number, deferDelay = 1) {
    return new StorageMutex('banzai', {
      storage: tabStorage(tab, writeDelay),
      pageId: tab,
      now: () => now,
      defer: (cb) => at(deferDelay, cb),
      cancel: (id) => cancel(id as number),
    });
  }

  function runUntil(limit = 10_000) {
    while (queue.length) {
      queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const next = queue.shift()!;
      if (next.at > limit) break;
      now = next.at;
      next.run();
    }
  }

  return {
    makeTab,
    runUntil,
    at,
    log,
    note: (tab: string, text: string, tone?: SimEvent['tone']) => log.push({ t: now, tab, text, tone }),
    peek: (k = 'mutex_banzai') => shared.get(k) ?? null,
    now: () => now,
  };
}

/** Kịch bản: các tab cùng xin khoá ở thời điểm `startAt[i]`, trả về những tab tưởng mình giữ khoá. */
export function raceScenario(tabs: { id: string; writeDelay: number; startAt: number }[], ttlMs = 1000) {
  const sim = createSimulation();
  const winners: string[] = [];
  for (const t of tabs) {
    const m = sim.makeTab(t.id, t.writeDelay);
    sim.at(t.startAt, () => {
      sim.note(t.id, 'xin khoá');
      m.lock(
        () => {
          winners.push(t.id);
          sim.note(t.id, 'được khoá', 'ok');
        },
        () => sim.note(t.id, 'khoá đang bận, lùi', 'warn'),
        ttlMs,
      );
    });
  }
  sim.runUntil();
  return { winners, log: sim.log };
}

/** Bản dùng Web Locks API khi có: trình duyệt bảo đảm chỉ một tab chạy callback. */
export async function withWebLock<T>(name: string, fn: () => Promise<T> | T, opts: { ifAvailable?: boolean } = {}): Promise<T | null> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!locks) throw new Error('Trình duyệt không có navigator.locks');
  return locks.request(name, { ifAvailable: opts.ifAvailable ?? false }, async (lock) => (lock ? fn() : null));
}
