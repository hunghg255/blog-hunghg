/**
 * Tự đo xem hệ thống ghi log của chính mình làm rơi bao nhiêu sự kiện:
 * - mỗi "funnel" (một luồng thao tác có điểm đầu, điểm cuối) đếm số lần bắt đầu, kết thúc, huỷ
 *   vào localStorage, nên số đếm sống qua lần tải lại trang;
 * - cứ hết một cửa sổ thời gian thì gửi báo cáo:
 *   mất = còn dở từ cửa sổ trước + bắt đầu − kết thúc − huỷ − đang dở lúc này;
 *   rồi đặt lại số đếm, lấy "đang dở lúc này" làm "còn dở từ cửa sổ trước" của cửa sổ mới;
 * - đếm tổng và đếm riêng cho vài funnel nằm trong danh sách theo dõi;
 * - phát số thứ tự [phiên ngẫu nhiên, bộ đếm tăng dần] cho từng sự kiện, để máy chủ thấy lỗ hổng.
 * Ý tưởng từ FunnelReliabilityStatsCollector của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Counts {
  start: number;
  end: number;
  cancel: number;
  /** Số funnel còn dở khi cửa sổ trước đóng. */
  prev: number;
}

export interface LossRow extends Counts {
  ongoing: number;
  loss: number;
}

export interface LossReport {
  overall: LossRow;
  funnels: Record<string, LossRow>;
  windowStartSec: number;
}

export interface FunnelAuditOptions {
  storage: KeyValueStore | null;
  /** Funnel nào được đếm riêng. */
  watched?: string[];
  windowSec?: number;
  nowMs?: () => number;
  random?: () => number;
  prefix?: string;
}

const zero = (): Counts => ({ start: 0, end: 0, cancel: 0, prev: 0 });

/** mất = prev + start − end − cancel − ongoing. Âm nghĩa là đếm thừa kết thúc (vd. tab khác). */
export function lossOf(c: Counts, ongoing: number): LossRow {
  const { start, end, cancel, prev } = c;
  return { start, end, cancel, prev, ongoing, loss: prev + start - end - cancel - ongoing };
}

export function createFunnelAudit(o: FunnelAuditOptions) {
  const p = o.prefix ?? 'funnel_audit_';
  const KEY_ALL = p + 'overall';
  const KEY_EACH = p + 'watched';
  const KEY_SEQ = p + 'seq';
  const windowSec = o.windowSec ?? 1800;
  const nowMs = o.nowMs ?? Date.now;
  const random = o.random ?? Math.random;
  const watched = new Set(o.watched ?? []);

  // "đang dở" chỉ có thể đếm trong bộ nhớ của tab này: tab khác không thấy được
  let ongoing = 0;
  const ongoingEach = new Map<string, number>();
  const nowSec = () => Math.floor(nowMs() / 1000);

  function readJson<T>(key: string): T | null {
    if (!o.storage) return null;
    try {
      const raw = o.storage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
  function writeJson(key: string, v: unknown) {
    try {
      o.storage?.setItem(key, JSON.stringify(v));
    } catch {
      // hết quota: lần này không đếm được
    }
  }

  type Overall = Counts & { lastFlushSec: number };
  function overall(): Overall | null {
    if (!o.storage) return null;
    return readJson<Overall>(KEY_ALL) ?? { ...zero(), lastFlushSec: nowSec() };
  }

  function bump(field: 'start' | 'end' | 'cancel', funnel: string, delta: 1 | -1) {
    const all = overall();
    if (!all) return;
    all[field] += 1;
    ongoing += delta;
    writeJson(KEY_ALL, all);
    if (!watched.has(funnel)) return;
    const each = readJson<Record<string, Counts>>(KEY_EACH) ?? {};
    const row = each[funnel] ?? zero();
    row[field] += 1;
    each[funnel] = row;
    ongoingEach.set(funnel, Math.max(0, (ongoingEach.get(funnel) ?? 0) + delta));
    writeJson(KEY_EACH, each);
  }

  return {
    start: (funnel: string) => bump('start', funnel, 1),
    end: (funnel: string) => bump('end', funnel, -1),
    cancel: (funnel: string) => bump('cancel', funnel, -1),

    /** Gửi báo cáo nếu cửa sổ đã hết, không thì trả null. */
    maybeFlush(): LossReport | null {
      const all = overall();
      if (!all || nowSec() - all.lastFlushSec < windowSec) return null;
      const each = readJson<Record<string, Counts>>(KEY_EACH) ?? {};
      const report: LossReport = {
        overall: lossOf(all, ongoing),
        funnels: Object.fromEntries(
          Object.entries(each).map(([f, c]) => [f, lossOf(c, ongoingEach.get(f) ?? 0)]),
        ),
        windowStartSec: all.lastFlushSec,
      };
      writeJson(KEY_ALL, { ...zero(), prev: ongoing, lastFlushSec: nowSec() });
      writeJson(
        KEY_EACH,
        Object.fromEntries(Object.keys(each).map((f) => [f, { ...zero(), prev: ongoingEach.get(f) ?? 0 }])),
      );
      return report;
    },

    /**
     * Số thứ tự cho sự kiện kế tiếp. Phiên là số ngẫu nhiên 16 bit chọn một lần
     * rồi giữ trong storage; bộ đếm tăng 1 mỗi lần gọi.
     */
    nextSequence(): [session: number, counter: number] | null {
      if (!o.storage) return null;
      const cur = readJson<{ session: number; counter: number }>(KEY_SEQ);
      const next = cur && cur.counter
        ? { session: cur.session, counter: cur.counter + 1 }
        : { session: Math.floor(random() * 65536), counter: 1 };
      writeJson(KEY_SEQ, next);
      return [next.session, next.counter];
    },

    ongoing: () => ongoing,
    snapshot: () => overall(),
  };
}

/** Phía máy chủ: từ các số thứ tự nhận được, đếm bao nhiêu số bị thiếu theo từng phiên. */
export function countGaps(seqs: Array<[number, number]>): Record<number, { received: number; missing: number }> {
  const by = new Map<number, number[]>();
  for (const [s, c] of seqs) (by.get(s) ?? by.set(s, []).get(s)!).push(c);
  const out: Record<number, { received: number; missing: number }> = {};
  for (const [s, cs] of by) {
    const uniq = [...new Set(cs)].sort((a, b) => a - b);
    // chỉ biết thiếu ở giữa và ở đầu (từ 1); mất ở đuôi thì phải chờ số sau mới thấy
    out[s] = { received: uniq.length, missing: uniq[uniq.length - 1] - uniq.length };
  }
  return out;
}
