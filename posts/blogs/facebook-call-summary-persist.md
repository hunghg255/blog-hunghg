---
title: 'Học từ Facebook #249: Bản tóm tắt cuộc gọi sống qua lần tải lại, và bản mồ côi gửi ở lần mở sau'
description: 'Cửa sổ gọi video của Facebook có thể bị tải lại hay đóng giữa cuộc gọi, nhưng đội làm cuộc gọi vẫn cần một bản tóm tắt đầy đủ: mốc báo hiệu, thời gian gọi, chất lượng mạng, lý do kết thúc. FBRTCCallSummary ghi bản tóm tắt xuống localStorage liên tục, đọc lại khi cửa sổ mở lại, và trang mở sau sẽ gửi những bản không ai ghi trong 3 phút. Bài này đọc hai đồng hồ, phiên bản JSON, khoá thử lại giữa các tab và quy tắc 5 phút, rồi viết lại có test.'
date: '2026-12-17T15:10'
series: facebook
seriesOrder: 249
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-call-summary-persist.png
tags: ['facebook', 'webrtc', 'localstorage', 'logging', 'reliability']
---

Một cuộc gọi video trên Facebook chạy trong một cửa sổ bật lên riêng. Khi cuộc gọi kết thúc, cửa sổ gửi một bản tóm tắt về server: offer gửi lúc nào, answer tới lúc nào, mất bao lâu để kết nối, jitter trung bình bao nhiêu, ai cúp máy. Kế hoạch đó chỉ đúng khi mọi thứ suôn sẻ. Thực tế, cửa sổ có thể bị tải lại giữa chừng, bị đóng trước khi kịp gửi, hoặc cả trình duyệt bị tắt. Những cuộc gọi hỏng lại chính là những cuộc gọi đội làm cuộc gọi cần dữ liệu nhất.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) có ba module lo việc này. `FBRTCCallSummary` là bản tóm tắt của một cuộc gọi. `FBRTCCallSummaryStore` cất các bản tóm tắt trong localStorage. `FBRTCMediaMetricTracker` gom số đo chất lượng mạng thành thống kê gọn. [#245](/blogs/facebook-call-popup-nonce-handshake) đã đọc cách cửa sổ gọi bắt tay với tab chính; bài này đọc phần ghi nhớ của nó.

> [!TIP]
> **Tóm tắt**
> - Mỗi mốc báo hiệu (`s_o` gửi offer, `r_a` nhận answer, `connected`, `ended`...) chỉ ghi lần đầu. Lượt gửi lại có tên riêng (`s_o2`), nên nhìn log biết offer phải gửi hai lần.
> - Hai đồng hồ: mốc tính bằng đồng hồ treo tường từ lúc bắt đầu cuộc gọi; "thời gian gọi" là đồng hồ đơn điệu cộng dồn qua các lần mở, không tính quãng cửa sổ đã đóng.
> - JSON có số phiên bản (bản gốc: hiện tại 24, cũ nhất còn đọc 19) và danh sách trường bắt buộc. Thiếu một trường thì bỏ cả bản.
> - Ghi xuống kho kiểu đọc, sửa, đọc lại rồi so: khác thì có tab khác vừa ghi, thử lại (3 lần, từ lần thứ hai cách 2 giây). Bản trong kho mới hơn thì không ghi đè.
> - Mục không được ghi trong 3 phút là bản mồ côi: trang mở sau gửi đi rồi xoá. Bản tóm tắt quá 5 phút chưa ghi thì tự từ chối ghi tiếp.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/call-summary" title="Demo tóm tắt cuộc gọi qua lần tải lại" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/call-summary" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/callSummary.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/callSummary.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo dùng đồng hồ ảo: mỗi bước tiến 0,8 giây. Bấm "Mở cửa sổ gọi", "Gửi offer", "Gửi lại offer", "Nhận answer", "Kết nối" và vài lần "Mẫu jitter". Ô Mốc liệt kê mốc đã ghi; bấm "Gửi offer" lần nữa chỉ thấy "mốc đã có, bỏ qua". Bấm "Tải lại cửa sổ": đồng hồ đơn điệu của trang về 0, nhưng bản tóm tắt được lấy lại từ kho và ô Thời gian gọi đi tiếp từ chỗ cũ. Bấm "Đóng cửa sổ", "Tua 4 phút" rồi "Mở trang lần sau": bản tóm tắt bị bỏ dở được gửi đi (ô Đã gửi tăng) và xoá khỏi kho. "Tab khác ghi xen" làm lần ghi kế tiếp gặp một tab khác chen vào: nhật ký hiện "có tab khác vừa ghi, thử lại", sau đó kho có cả hai mục.

## Facebook làm thế nào?

Mốc được ghi qua một hàm duy nhất, chỉ lần đầu, với hai giá trị:

```js
// FBRTCCallSummary (rút gọn, tên hàm đặt lại cho dễ đọc)
recordMilestone(name) {
  if (this.signalingTime[name] == null) {
    this.signalingTime[name] = Date.now() - this.startTime;     // đồng hồ treo tường
    this.callTimeAt[name] = this.accumulatedCallTime();         // đồng hồ đơn điệu cộng dồn
  }
}
accumulatedCallTime() {
  return Math.floor(this.restoredCallTime + performanceNow() - this.pageStart);
}
onOfferSent(msg) { this.recordMilestone(msg.retried ? 's_o2' : 's_o'); }
```

`save` ghi bản tóm tắt vào kho, trừ khi lần ghi trước đã quá 5 phút:

```js
save(store) {
  const now = performanceNow();
  if (now - this.lastSaved > 5 * 60 * 1000) {
    logger.logInfo(peerID, callID, 'Summary too old: ' + (now - this.lastSaved));
    return;
  }
  store.storeCallSummary(peerID, callID, this);
  this.lastSaved = now;
}
```

Đọc lại từ JSON kiểm phiên bản và từng trường bắt buộc:

```js
static fromJsonString(json) {
  const o = JSON.parse(json);
  if (o.version < OLDEST_SUPPORTED_SUMMARY_VERSION) return null;   // 19; bản hiện tại là 24
  for (const k of ['peerID', 'callID', 'isCaller', 'startTime', 'trigger', 'signalingTime',
                   'endCallReason', 'isRemoteEnded', 'lastUpdatedTime', 'lastSerializedTime'])
    if (!(k in o)) return null;
  const s = new FBRTCCallSummary(o);   // constructor đặt pageStart = performanceNow()
  s.restoredCallTime = o.accumulatedCallTime;
  // ... chép hàng chục trường khác
  return s;
}
```

Kho bọc localStorage qua `CacheStorage` với tiền tố `RTC_CALL_SUMMARY_`. Mỗi mục là `{__t: Date.now(), __d: json}`. Ghi luôn đi qua một hàm "khoá" tự chế:

```js
// FBRTCCallSummaryStore, hàm khoá (rút gọn, tên đặt lại)
update(mutate, onError, retries = 3, delayed = false) {
  let draft = this.getCallSummaries();
  const before = this.getCallSummaries();
  draft = mutate(draft);
  if (draft === null) return;
  const after = this.getCallSummaries();
  if (areEqual(before, after)) this.storage.set(KEY, draft);
  else if (retries > 0) {
    onError('Retry lock');
    const again = () => this.update(mutate, onError, retries - 1, true);
    delayed ? setTimeout(again, 2000) : again();
  } else onError('Failed to lock');
}
storeCallSummary(peer, call, summary) {
  this.update((all) => {
    const old = all[key(peer, call)];
    if (old && parse(old.__d).lastUpdatedTime > summary.lastUpdatedTime) return null; // 'Outdated summaries'
    all[key(peer, call)] = { __t: Date.now(), __d: summary.toJsonString() };
    return all;
  }, ...);
}
```

Khi cửa sổ gọi mở, `restoreOrInitialize` lấy bản trong kho. Không có thì tạo bản mới và ghi lỗi "Missing call summary from storage" (trừ khi người dùng bấm gọi lại). Trang nào mở cũng gọi `logSavedSummaries`: lấy các mục có `__t` cũ hơn 3 phút, gửi từng bản lên server rồi xoá.

## Bên trong: hai đồng hồ và bốn thời hạn

**Hai đồng hồ.** `Date.now()` là giờ thật, so được giữa các trang và giữa máy với server, nhưng nhảy khi người dùng chỉnh giờ hay máy đồng bộ NTP. `performance.now()` không nhảy, nhưng mỗi trang có gốc riêng và về 0 khi tải lại. Bản tóm tắt dùng cả hai: mốc báo hiệu theo giờ thật (để ghép với log server), thời gian gọi theo đồng hồ đơn điệu cộng dồn. Khi đọc lại, `restoredCallTime` là phần đã dồn, còn `pageStart` là "bây giờ" của trang mới. Quãng cửa sổ đóng nằm giữa hai lần đó nên không được tính.

Có một nhánh ngược lại: nếu bản tóm tắt đọc lên có cờ `unsetOnRetrieve`, mã gốc xoá các trường kết thúc (lý do, ai cúp máy, mốc `ended`) và đặt `pageStart = 0`. Thời gian gọi lúc đó tính cả quãng từ khi trang bắt đầu tải. Tôi đoán đây là trường hợp cuộc gọi được nối lại sau khi tưởng đã kết thúc, nên phải bỏ dữ liệu kết thúc cũ.

**Bốn thời hạn.** 2 giây giữa các lần thử lại khoá. 3 lần thử. 3 phút không ghi thì thành mồ côi. 5 phút không ghi thì bản tóm tắt tự từ chối ghi tiếp. Hai con số cuối liên quan nhau. Cửa sổ gọi ghi định kỳ khi còn sống; nếu nó bị đóng băng (tab nền bị trình duyệt hãm hẹn giờ, máy ngủ) quá 3 phút, trang khác có thể đã gửi và xoá bản của nó. Khi tỉnh lại sau hơn 5 phút, nếu được ghi tiếp thì nó sẽ tạo lại một mục đã gửi, và server nhận hai bản cho một cuộc gọi. Quy tắc 5 phút chặn việc đó. Vì `lastSaved` chỉ cập nhật khi ghi thành công, một khi đã quá hạn thì bản tóm tắt đó không bao giờ ghi lại được. Trông như lỗi, nhưng tôi suy luận đây là chủ ý: thà mất phần cuối còn hơn gửi trùng.

**Khoá không phải khoá.** Hàm `update` đọc hai bản, sửa một bản, đọc bản thứ ba rồi so bản thứ hai với bản thứ ba. Nếu một tab khác ghi trong quãng sửa, hai bản khác nhau và lượt này làm lại từ đầu. Lần thử lại đầu chạy ngay, các lần sau cách 2 giây. Nhưng giữa lần đọc thứ ba và lần `set` vẫn có một khe: tab khác ghi đúng lúc đó thì dữ liệu của nó mất. Cách này giảm va chạm, không loại bỏ va chạm. [#120](/blogs/facebook-storage-mutex) đọc một khoá giữa các tab chặt hơn, cũng dựng trên localStorage.

**Thống kê chạy.** `FBRTCMediaMetricTracker` không giữ từng mẫu cho hầu hết số đo. Mỗi số đo là `{min, max, total, count, mean, first, current}`, cập nhật theo từng mẫu. Bản tóm tắt nhờ vậy nhỏ và ghi được thường xuyên. Riêng bộ đệm jitter giữ mảng mẫu thô để sắp xếp lấy trung vị và các phân vị 5, 50, 95; khoá xuất ra có hậu tố như `_p95`, `_avg`. Khi luồng gửi video đổi, khoá thống kê được đổi tên theo luồng mới (tôi đoán là lúc đổi camera hay chia sẻ màn hình).

## Viết lại

::: spoiler `src/lib/callSummary.ts`: mốc lần đầu, hai đồng hồ, kho thử lại và bản mồ côi
```ts /**
 * Bản tóm tắt cuộc gọi sống qua lần tải lại cửa sổ gọi, và bản "mồ côi" được gửi ở lần mở sau.
 *
 * - `CallSummary` ghi mốc của cuộc gọi (gửi offer, nhận answer, kết nối, kết thúc...). Mỗi mốc chỉ
 *   ghi lần đầu; lượt gửi lại có tên riêng (`s_o` và `s_o2`), nên nhìn log biết offer phải gửi lại.
 *   Mỗi mốc có hai giá trị: mili giây tính từ lúc bắt đầu theo đồng hồ treo tường, và "thời gian
 *   gọi" cộng dồn theo đồng hồ đơn điệu, không tính quãng cửa sổ đã đóng.
 * - Số đo chất lượng (jitter, mất gói...) lưu dạng thống kê chạy: đếm, tổng, nhỏ nhất, lớn nhất, đầu
 *   tiên, hiện tại. Không giữ mẫu nên bản tóm tắt nhỏ, ghi xuống storage được thường xuyên.
 * - `toJSON` có số phiên bản. `fromJSON` trả null khi JSON hỏng, phiên bản cũ hơn mức còn hỗ trợ, hoặc
 *   thiếu trường bắt buộc: thà mất một bản tóm tắt còn hơn gửi bản sai.
 * - `save` từ chối ghi nếu lần ghi trước đã quá `staleMs` (mặc định 5 phút): bản tóm tắt lâu không ai
 *   ghi coi như của một trang đã chết.
 * - `SummaryStore` ghi theo kiểu đọc, sửa, đọc lại rồi so: nếu tab khác đã ghi xen vào thì thử lại (3
 *   lần). Bản trong storage mới hơn bản định ghi thì bỏ qua. Mỗi mục kèm giờ ghi; mục không ai đụng
 *   tới trong 3 phút là bản mồ côi, `flushOrphans` gửi đi rồi xoá.
 *
 * Ý tưởng từ FBRTCCallSummary, FBRTCCallSummaryStore và FBRTCMediaMetricTracker của Facebook. Đây là
 * bản viết lại, gọn hơn nhiều: bản gốc có hàng chục trường thiết bị, codec, leo thang cuộc gọi nhóm.
 */

export const SUMMARY_VERSION = 3;
export const OLDEST_SUPPORTED_VERSION = 2;

export type SignalKind = 'offer' | 'answer' | 'offer_ack' | 'answer_ack';
const SIGNAL_CODE: Record<SignalKind, string> = { offer: 'o', answer: 'a', offer_ack: 'oack', answer_ack: 'aack' };

export interface RunningStat {
  count: number;
  total: number;
  min: number;
  max: number;
  first: number;
  current: number;
}

export function addSample(stat: RunningStat | undefined, v: number): RunningStat {
  if (!stat) return { count: 1, total: v, min: v, max: v, first: v, current: v };
  return {
    count: stat.count + 1,
    total: stat.total + v,
    min: Math.min(stat.min, v),
    max: Math.max(stat.max, v),
    first: stat.first,
    current: v,
  };
}

export const mean = (s: RunningStat) => s.total / s.count;

export interface Clocks {
  /** Đồng hồ treo tường, ms (Date.now). */
  wall: () => number;
  /** Đồng hồ đơn điệu của trang hiện tại, ms (performance.now): về 0 khi trang tải lại. */
  mono: () => number;
}

export interface SummaryOptions {
  peerId: string;
  callId: string;
  isCaller: boolean;
  clocks: Clocks;
  staleMs?: number;
}

export class CallSummary {
  readonly peerId: string;
  readonly callId: string;
  readonly isCaller: boolean;
  version = SUMMARY_VERSION;
  startTime: number;
  /** ms từ startTime, theo đồng hồ treo tường. */
  marks: Record<string, number> = {};
  /** thời gian gọi cộng dồn tại lúc ghi mốc. */
  callTimeMarks: Record<string, number> = {};
  stats: Record<string, RunningStat> = {};
  endReason: string | null = null;
  openCount = 0;
  lastUpdated: number;
  private accumulated = 0;
  private monoBase: number;
  private lastSave: number;
  private readonly clocks: Clocks;
  private readonly staleMs: number;

  constructor(o: SummaryOptions) {
    this.peerId = o.peerId;
    this.callId = o.callId;
    this.isCaller = o.isCaller;
    this.clocks = o.clocks;
    this.staleMs = o.staleMs ?? 5 * 60_000;
    this.startTime = o.clocks.wall();
    this.lastUpdated = this.startTime;
    this.monoBase = o.clocks.mono();
    this.lastSave = this.monoBase;
  }

  get key(): string {
    return `${this.peerId}:${this.callId}`;
  }

  /** Thời gian gọi: phần đã dồn từ các lần mở trước + phần của trang này. */
  callTime(): number {
    return Math.floor(this.accumulated + (this.clocks.mono() - this.monoBase));
  }

  /** Ghi mốc, chỉ lần đầu. Trả false nếu mốc đã có. */
  mark(name: string): boolean {
    this.touch();
    if (this.marks[name] != null) return false;
    this.marks[name] = this.clocks.wall() - this.startTime;
    this.callTimeMarks[name] = this.callTime();
    return true;
  }

  /** Tin báo hiệu: `retried` (cờ trong tin) chọn tên mốc riêng cho lượt gửi lại. */
  signal(dir: 'sent' | 'recv', kind: SignalKind, retried: boolean): boolean {
    const name = `${dir === 'sent' ? 's' : 'r'}_${SIGNAL_CODE[kind]}${retried ? '2' : ''}`;
    return this.mark(name);
  }

  sample(metric: string, value: number | null | undefined): void {
    if (value == null) return;
    this.stats[metric] = addSample(this.stats[metric], value);
    this.touch();
  }

  popupOpened(): void {
    this.openCount++;
    this.touch();
  }

  end(reason: string): void {
    this.endReason = reason;
    this.mark('ended');
  }

  get ended(): boolean {
    return this.marks.ended != null;
  }

  private touch(): void {
    this.lastUpdated = this.clocks.wall();
  }

  /** Ghi xuống store; false nếu bản tóm tắt đã quá lâu không được ghi. */
  save(store: SummaryStore): boolean {
    const now = this.clocks.mono();
    if (now - this.lastSave > this.staleMs) return false;
    store.put(this);
    this.lastSave = now;
    return true;
  }

  toJSON(): string {
    return JSON.stringify({
      version: this.version,
      peerId: this.peerId,
      callId: this.callId,
      isCaller: this.isCaller,
      startTime: this.startTime,
      marks: this.marks,
      callTimeMarks: this.callTimeMarks,
      stats: this.stats,
      endReason: this.endReason,
      openCount: this.openCount,
      lastUpdated: this.lastUpdated,
      accumulated: this.callTime(),
    });
  }

  static fromJSON(text: string, clocks: Clocks, staleMs?: number): CallSummary | null {
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(text);
    } catch {
      return null;
    }
    if (typeof o !== 'object' || o === null) return null;
    if (typeof o.version !== 'number' || o.version < OLDEST_SUPPORTED_VERSION) return null;
    for (const k of ['peerId', 'callId', 'isCaller', 'startTime', 'marks', 'lastUpdated'])
      if (!Object.prototype.hasOwnProperty.call(o, k)) return null;
    const s = new CallSummary({
      peerId: String(o.peerId),
      callId: String(o.callId),
      isCaller: !!o.isCaller,
      clocks,
      staleMs,
    });
    s.version = o.version;
    s.startTime = o.startTime as number;
    s.marks = { ...(o.marks as Record<string, number>) };
    s.callTimeMarks = { ...((o.callTimeMarks as Record<string, number>) ?? {}) };
    s.stats = { ...((o.stats as Record<string, RunningStat>) ?? {}) };
    s.endReason = (o.endReason as string | null) ?? null;
    s.openCount = (o.openCount as number) ?? 0;
    s.lastUpdated = o.lastUpdated as number;
    // Dồn từ bản đã lưu; monoBase là "bây giờ" của trang mới, nên quãng cửa sổ đóng không được tính.
    s.accumulated = (o.accumulated as number) ?? 0;
    return s;
  }
}

/** Kho chuỗi tối thiểu, như localStorage. */
export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface Entry {
  t: number;
  d: string;
}
type Table = Record<string, Entry>;

export interface StoreOptions {
  kv: KV;
  clocks: Clocks;
  key?: string;
  orphanMs?: number;
  retries?: number;
  /** Hẹn thử lại; mặc định setTimeout 2 giây. Lượt thử lại đầu tiên chạy ngay. */
  schedule?: (fn: () => void) => void;
  onError?: (msg: string) => void;
}

export class SummaryStore {
  private readonly kv: KV;
  private readonly clocks: Clocks;
  private readonly key: string;
  private readonly orphanMs: number;
  private readonly retries: number;
  private readonly schedule: (fn: () => void) => void;
  private readonly onError: (msg: string) => void;

  constructor(o: StoreOptions) {
    this.kv = o.kv;
    this.clocks = o.clocks;
    this.key = o.key ?? 'call_summaries';
    this.orphanMs = o.orphanMs ?? 3 * 60_000;
    this.retries = o.retries ?? 3;
    this.schedule = o.schedule ?? ((fn) => setTimeout(fn, 2000));
    this.onError = o.onError ?? (() => {});
  }

  private read(): Table {
    try {
      return JSON.parse(this.kv.getItem(this.key) ?? '{}') as Table;
    } catch {
      return {};
    }
  }

  /**
   * Đọc, sửa, rồi đọc lại và so chuỗi: khác thì có tab khác vừa ghi, làm lại. Lưu ý: giữa lần đọc
   * lại và lần ghi vẫn còn một khe nhỏ, nên đây là giảm va chạm chứ không phải khoá thật.
   */
  update(mutate: (t: Table) => Table | null, left = this.retries, delayed = false): void {
    const before = this.kv.getItem(this.key);
    const next = mutate(this.read());
    if (next === null) return;
    if (this.kv.getItem(this.key) === before) {
      this.kv.setItem(this.key, JSON.stringify(next));
      return;
    }
    if (left <= 0) {
      this.onError('không ghi được sau khi thử lại');
      return;
    }
    this.onError('có tab khác vừa ghi, thử lại');
    const again = () => this.update(mutate, left - 1, true);
    if (delayed) this.schedule(again);
    else again();
  }

  put(s: CallSummary): void {
    this.update((t) => {
      const old = t[s.key] && CallSummary.fromJSON(t[s.key].d, this.clocks);
      if (old && old.lastUpdated > s.lastUpdated) return null; // bản trong kho mới hơn
      t[s.key] = { t: this.clocks.wall(), d: s.toJSON() };
      return t;
    });
  }

  get(peerId: string, callId: string): CallSummary | null {
    const e = this.read()[`${peerId}:${callId}`];
    return e ? CallSummary.fromJSON(e.d, this.clocks) : null;
  }

  remove(keys: string[]): void {
    this.update((t) => {
      for (const k of keys) delete t[k];
      return t;
    });
  }

  /** Mục không được ghi trong `orphanMs`: trang của nó đã đóng hoặc treo. */
  orphans(): CallSummary[] {
    const now = this.clocks.wall();
    const out: CallSummary[] = [];
    for (const e of Object.values(this.read())) {
      if (now - e.t < this.orphanMs) continue;
      const s = CallSummary.fromJSON(e.d, this.clocks);
      if (s) out.push(s);
    }
    return out;
  }

  /** Gửi các bản mồ côi rồi xoá chúng; trả số bản đã gửi. */
  flushOrphans(send: (s: CallSummary) => void): number {
    const list = this.orphans();
    list.forEach(send);
    if (list.length) this.remove(list.map((s) => s.key));
    return list.length;
  }

  raw(): Table {
    return this.read();
  }
}

/** Mở cửa sổ gọi: lấy bản đã lưu nếu có, không thì tạo mới (và báo là thiếu). */
export function restoreOrCreate(
  store: SummaryStore,
  o: SummaryOptions,
): { summary: CallSummary; restored: boolean } {
  const old = store.get(o.peerId, o.callId);
  if (old) return { summary: old, restored: true };
  const s = new CallSummary(o);
  s.mark('started');
  return { summary: s, restored: false };
}
```
:::

## Đi qua code

`CallSummary` nhận `clocks` gồm `wall` và `mono` thay vì gọi thẳng `Date.now()` và `performance.now()`. Test và demo vì thế chạy được với đồng hồ ảo. `monoBase` là giá trị `mono()` lúc tạo đối tượng; `callTime()` cộng phần đã dồn (`accumulated`) với `mono() - monoBase`.

`mark` trả về `true` nếu mốc mới được ghi, `false` nếu đã có. `signal` dựng tên mốc từ hướng (`s` hay `r`), loại tin và cờ gửi lại. `sample` bỏ qua giá trị rỗng và cập nhật thống kê chạy bằng `addSample`, một hàm thuần trả về đối tượng mới.

`save` giữ quy tắc 5 phút của bản gốc: so `mono()` với `lastSave`, quá hạn thì trả `false` và không cập nhật `lastSave`. Một bản tóm tắt vừa đọc lại từ kho có `lastSave` là thời điểm đọc, nên tải lại cửa sổ không làm nó quá hạn.

`toJSON` ghi `accumulated: callTime()`. `fromJSON` kiểm JSON hợp lệ, `version` không cũ hơn `OLDEST_SUPPORTED_VERSION`, đủ sáu trường bắt buộc (kiểm bằng `hasOwnProperty`, nên một trường có giá trị `null` vẫn tính là có). Đối tượng mới có `monoBase` là "bây giờ", đúng ý "không tính quãng đóng".

`SummaryStore.update` giữ cách so trước, ghi sau của bản gốc nhưng so chuỗi thô thay vì so sâu hai object. Chuỗi giống nhau thì object giống nhau, và so chuỗi rẻ hơn. `schedule` là tham số: demo dùng 300 ms, test chạy ngay. `put` trả `null` từ hàm sửa khi bản trong kho mới hơn, và `update` hiểu `null` là "không cần ghi".

`orphans` lọc theo giờ ghi `t` của mục, không theo `lastUpdated` bên trong bản tóm tắt. Hai giá trị khác nhau: `t` là lúc kho được ghi, `lastUpdated` là lúc cuộc gọi có sự kiện cuối. Một cuộc gọi im lặng lâu nhưng cửa sổ vẫn ghi định kỳ thì không bị coi là mồ côi. `restoreOrCreate` trả thêm cờ `restored` để nơi gọi tự quyết có báo "thiếu bản tóm tắt" hay không.

## Tại sao không làm cách khác?

**Gửi bản tóm tắt bằng `sendBeacon` lúc cửa sổ đóng.** Nên làm, nhưng không đủ. `pagehide` không chạy khi tiến trình bị giết, máy hết pin hay trình duyệt sập. Ghi xuống storage liên tục rồi để lần mở sau dọn là lớp an toàn thứ hai.

**IndexedDB thay localStorage.** IndexedDB có giao dịch thật nên không cần khoá tự chế. Đổi lại, nó bất đồng bộ, và cửa sổ đang đóng có thể không kịp hoàn tất giao dịch. localStorage ghi đồng bộ, dữ liệu vài KB thì chậm không đáng kể.

**Web Locks API.** `navigator.locks.request` cho khoá thật giữa các tab cùng origin. Mã này có từ trước khi Web Locks phổ biến; ngày nay nên dùng nó trước, giữ cách so trước ghi sau làm dự phòng.

**Giữ mọi mẫu rồi tính lúc gửi.** Một cuộc gọi 30 phút lấy mẫu mỗi giây có 1800 mẫu cho mỗi số đo. Ghi chừng đó xuống localStorage mỗi lần lưu là phí. Thống kê chạy đủ cho trung bình, nhỏ nhất, lớn nhất; chỉ số đo cần phân vị mới giữ mẫu.

## Edge case và cạm bẫy

- **Khe 3 tới 5 phút.** Một trang treo 4 phút: mục của nó đã quá 3 phút nên trang khác có thể gửi và xoá, nhưng chưa quá 5 phút nên khi tỉnh lại nó vẫn ghi được và tạo lại mục. Server có thể nhận hai bản. Nếu cần chặt, đặt hạn từ chối ghi nhỏ hơn hạn mồ côi, hoặc gắn số thứ tự để server bỏ bản trùng.
- **Hai tab cùng gửi bản mồ côi.** Hai trang mở cùng lúc đều thấy cùng một mục quá 3 phút, đều gửi rồi mới xoá. Server phải chịu được bản trùng theo `peerId` và `callId`.
- **Phiên bản.** Thêm trường mới thì tăng phiên bản. Chỉ nâng `OLDEST_SUPPORTED_VERSION` khi bản cũ thật sự không đọc được, vì mọi bản tóm tắt cũ hơn mức đó sẽ bị bỏ khi đọc.
- **Đồng hồ treo tường lùi.** Người dùng chỉnh giờ lùi thì mốc có thể âm, và phép so `lastUpdated` trong `put` có thể từ chối bản mới. Bản gốc chịu cùng rủi ro.
- **Quota.** localStorage đầy thì `setItem` ném lỗi. Bản viết lại để lỗi đi lên nơi gọi; ứng dụng thật nên bọc lại như [#157](/blogs/facebook-safe-web-storage).
- **Dữ liệu cá nhân.** Bản gốc gắn thông tin thiết bị (số nhân CPU, bộ nhớ, loại mạng, tỉ lệ điểm ảnh). Nằm trong localStorage, chúng đọc được bởi mọi script cùng origin; chỉ lưu những gì thật sự cần.

## Dùng trong dự án

Mẫu này hợp với mọi phiên dài cần báo cáo cuối phiên: cuộc gọi, buổi học trực tuyến, phiên chỉnh sửa tài liệu, bài kiểm tra có giờ. Ba ý mang theo được:

1. Ghi bản tóm tắt xuống storage liên tục, đọc lại khi trang mở lại, và để lần mở sau gửi những bản bị bỏ dở.
2. Tách giờ thật (để ghép với server) và thời gian đơn điệu cộng dồn (để đo thời lượng).
3. Có phiên bản và trường bắt buộc khi đọc lại; hỏng thì bỏ.

```ts
const clocks = { wall: Date.now, mono: () => performance.now() };
const store = new SummaryStore({ kv: localStorage, clocks });
store.flushOrphans((s) => navigator.sendBeacon('/log/call', s.toJSON()));

const { summary } = restoreOrCreate(store, { peerId, callId, isCaller: true, clocks });
summary.popupOpened();
const timer = setInterval(() => summary.save(store), 10_000);
pc.addEventListener('connectionstatechange', () => pc.connectionState === 'connected' && summary.mark('connected'));
addEventListener('pagehide', () => summary.save(store));
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, test } from 'vitest';
import { CallSummary, SummaryStore, restoreOrCreate, type KV } from './callSummary';

function env() {
  const t = { wall: 1_000_000, mono: 0 };
  const clocks = { wall: () => t.wall, mono: () => t.mono };
  const map = new Map<string, string>();
  const kv: KV = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  const store = new SummaryStore({ kv, clocks, schedule: (fn) => fn() });
  const opts = { peerId: '1', callId: 'c', isCaller: true, clocks };
  return { t, clocks, map, kv, store, opts };
}

describe('callSummary', () => {
  test('mốc chỉ ghi lần đầu, lượt gửi lại có tên riêng', () => {
    const { t, opts } = env();
    const s = new CallSummary(opts);
    t.wall += 100;
    expect(s.signal('sent', 'offer', false)).toBe(true);
    t.wall += 100;
    expect(s.signal('sent', 'offer', false)).toBe(false);
    s.signal('sent', 'offer', true);
    expect(s.marks).toEqual({ s_o: 100, s_o2: 200 });
  });

  test('tải lại cửa sổ: lấy lại bản đã lưu, thời gian gọi không tính quãng đóng', () => {
    const { t, store, opts } = env();
    const a = restoreOrCreate(store, opts).summary;
    t.mono += 5000;
    a.save(store);
    t.wall += 60_000; // cửa sổ đóng một phút
    t.mono = 0; // trang mới
    const b = restoreOrCreate(store, opts);
    expect(b.restored).toBe(true);
    t.mono += 2000;
    expect(b.summary.callTime()).toBe(7000);
  });

  test('JSON phiên bản cũ hoặc thiếu trường thì bỏ', () => {
    const { clocks } = env();
    expect(CallSummary.fromJSON('{"version":1}', clocks)).toBeNull();
    expect(CallSummary.fromJSON('{"version":3,"peerId":"1"}', clocks)).toBeNull();
    expect(CallSummary.fromJSON('không phải json', clocks)).toBeNull();
  });

  test('quá 5 phút không ghi thì không ghi nữa', () => {
    const { t, store, opts } = env();
    const s = new CallSummary(opts);
    t.mono += 6 * 60_000;
    expect(s.save(store)).toBe(false);
  });

  test('tab khác ghi xen: thử lại và giữ dữ liệu của tab kia', () => {
    const { map, kv, clocks, opts } = env();
    let n = 0;
    const racy: KV = {
      getItem: (k) => {
        if (++n === 2) map.set(k, JSON.stringify({ 'x:y': { t: 0, d: '{}' } }));
        return kv.getItem(k);
      },
      setItem: kv.setItem,
    };
    const store = new SummaryStore({ kv: racy, clocks, schedule: (fn) => fn() });
    store.put(new CallSummary(opts));
    expect(Object.keys(store.raw()).sort()).toEqual(['1:c', 'x:y']);
  });

  test('bản không ai ghi trong 3 phút được gửi rồi xoá', () => {
    const { t, store, opts } = env();
    new CallSummary(opts).save(store);
    const sent: string[] = [];
    expect(store.flushOrphans((s) => sent.push(s.key))).toBe(0);
    t.wall += 3 * 60_000;
    expect(store.flushOrphans((s) => sent.push(s.key))).toBe(1);
    expect(sent).toEqual(['1:c']);
    expect(store.raw()).toEqual({});
  });
});
```
:::

## So với thư viện và chuẩn web

- **WebRTC Stats API** (`RTCPeerConnection.getStats()`) cung cấp `jitter`, `packetsLost`, `roundTripTime` theo từng luồng. Bản tóm tắt ở đây là lớp gom các số đó theo thời gian.
- **`callstats.io`** và các dịch vụ giám sát WebRTC tương tự gửi số đo định kỳ lên server thay vì cất ở client. Cách đó không mất dữ liệu khi tab đóng nhưng tốn băng thông suốt cuộc gọi.
- **Web Locks API** cho khoá thật giữa các tab; **BroadcastChannel** báo cho tab khác biết vừa có ghi.
- **`performance.timeOrigin`** cộng `performance.now()` cho giờ thật có độ phân giải cao, nhưng vẫn về gốc mới khi trang tải lại.
- Trong series: [#245 cửa sổ cuộc gọi bắt tay bằng nonce](/blogs/facebook-call-popup-nonce-handshake), [#120 khoá giữa các tab bằng localStorage](/blogs/facebook-storage-mutex), [#69 thống kê cửa sổ trượt](/blogs/facebook-moving-stat-intervals), [#167 tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- **#249 Tóm tắt cuộc gọi qua lần tải lại** (bài này)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




