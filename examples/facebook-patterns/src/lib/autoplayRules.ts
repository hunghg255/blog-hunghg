/**
 * Video nào được tự phát? Viết lại theo AutoplayRulesEngine + VideoPlayerAutoplayRulesProvider
 * + VideoAutoplayManagerX của Facebook.
 *
 * Hai tầng tách bạch:
 * 1. Mỗi video tự đánh giá một chuỗi luật nhỏ (hàm thuần). Luật đầu tiên không trả 'SKIP' thắng.
 *    Kết quả: ALLOW (được phép tự phát), PAUSE (phải dừng), IGNORE (đừng đụng vào, người dùng đang điều khiển).
 * 2. Manager gom các video ALLOW trong cùng một scope và chọn ĐÚNG MỘT video để phát: video gần tâm màn hình nhất.
 */

export type Decision = 'ALLOW' | 'PAUSE' | 'IGNORE';
export type RuleResult = Decision | 'SKIP';

export interface VideoState {
  /** Phần trăm diện tích video đang nằm trong viewport, 0..1 (null = chưa đo). */
  visiblePercentage: number | null;
  muted: boolean;
  paused: boolean;
  ended: boolean;
  lastPlayReason: 'user_initiated' | 'autoplay_initiated' | null;
  lastPauseReason: 'user_initiated' | 'autoplay_initiated' | null;
  /** Tab ẩn / app chạy nền. */
  backgrounded: boolean;
  /** Cây con chứa video đang bị ẩn (ví dụ tab khác của trang, dialog che). */
  hiddenSubtree: boolean;
  /** Ước lượng băng thông, bit/s. */
  bandwidthEstimate: number;
  isAd: boolean;
  /** Video bị "đóng băng" (ví dụ đang chuyển sang trình phát khác). */
  frozen: boolean;
}

export type Rule = ((s: VideoState) => RuleResult) & { displayName?: string };

const named = <T extends Rule>(name: string, fn: T): T => Object.assign(fn, { displayName: name });

// --- Các luật, mỗi luật một ý ---------------------------------------------------------------

export const ignoreOnFrozen = named('ignoreOnFrozen', (s: VideoState): RuleResult => (s.frozen ? 'IGNORE' : 'SKIP'));

/** Dưới ngưỡng hiển thị thì dừng. `null` (chưa đo) được coi là đủ, như bản gốc. */
export const pauseOnInvisible = (threshold: number) =>
  named(`pauseOnInvisible:${Math.round(threshold * 100)}%`, (s: VideoState): RuleResult => (s.visiblePercentage === null || s.visiblePercentage >= threshold ? 'SKIP' : 'PAUSE'));

export const pauseOnMutedInvisible = (threshold: number) => {
  const inner = pauseOnInvisible(threshold);
  return named(`pauseOnMutedInvisible:${Math.round(threshold * 100)}%`, (s: VideoState): RuleResult => (s.muted ? inner(s) : 'SKIP'));
};

export const pauseOnHiddenSubtree = named('pauseOnHiddenSubtree', (s: VideoState): RuleResult => (s.hiddenSubtree ? 'PAUSE' : 'SKIP'));

/** Chạy nền mà đang tắt tiếng thì dừng (đang có tiếng thì có thể người dùng đang nghe). */
export const pauseOnMutedBackgrounded = named('pauseOnMutedBackgrounded', (s: VideoState): RuleResult => (s.backgrounded && s.muted ? 'PAUSE' : 'SKIP'));

/** Người dùng đã bật tiếng và video đang chạy: để yên. */
export const ignoreOnUnmute = named('ignoreOnUnmute', (s: VideoState): RuleResult => (!s.muted && !s.paused ? 'IGNORE' : 'SKIP'));

/** Người dùng tự bấm dừng: đừng tự phát lại khi cuộn qua. */
export const ignoreOnUserPaused = named('ignoreOnUserPaused', (s: VideoState): RuleResult => (s.paused && s.lastPauseReason === 'user_initiated' ? 'IGNORE' : 'SKIP'));

/** Người dùng tự bấm phát (có tiếng): đừng dừng giùm họ. */
export const ignoreOnUserPlay = named('ignoreOnUserPlay', (s: VideoState): RuleResult => (!s.muted && !s.paused && s.lastPlayReason === 'user_initiated' ? 'IGNORE' : 'SKIP'));

export const ignoreOnEnded = named('ignoreOnEnded', (s: VideoState): RuleResult => (s.ended ? 'IGNORE' : 'SKIP'));

/** Mạng chậm (mặc định < 250 kbit/s): không tự phát. */
export const ignoreOnLowBandwidth = (minBps = 250_000) => named('ignoreOnLowBandwidth', (s: VideoState): RuleResult => (s.bandwidthEstimate < minBps ? 'IGNORE' : 'SKIP'));

export const defaultAllow = named('defaultAllow', (): RuleResult => 'ALLOW');

/** Hai bộ luật ví dụ, theo cấu trúc của preset `basic` và `default_feed`. */
export const PRESETS: Record<string, Rule[]> = {
  basic: [ignoreOnFrozen, pauseOnInvisible(0.5), pauseOnHiddenSubtree, ignoreOnUnmute, ignoreOnUserPaused, ignoreOnUserPlay, ignoreOnEnded],
  default_feed: [ignoreOnFrozen, pauseOnInvisible(0.5), ignoreOnLowBandwidth(), pauseOnMutedBackgrounded, pauseOnHiddenSubtree, ignoreOnUnmute, ignoreOnUserPaused, ignoreOnUserPlay, ignoreOnEnded],
};

/**
 * Engine: luật đầu tiên không trả 'SKIP' thắng; không luật nào lên tiếng thì dùng `fallback()`.
 * Ghi lại chỉ số luật thắng để debug ("tại sao video này không chạy?").
 */
export class AutoplayRulesEngine {
  private lastWinner = -2; // -2: chưa đánh giá; -1: dùng fallback
  private readonly rules: Rule[];
  constructor(rules: Rule[]) {
    this.rules = rules;
  }

  evaluate(state: VideoState | null, fallback: () => Decision = () => 'ALLOW'): Decision {
    let result = fallback();
    let winner = -1;
    if (state) {
      for (let i = 0; i < this.rules.length; i++) {
        const r = this.rules[i](state);
        if (r !== 'SKIP') {
          result = r;
          winner = i;
          break;
        }
      }
    }
    this.lastWinner = winner;
    return result;
  }

  winningRuleName(): string {
    if (this.lastWinner < 0) return this.lastWinner === -1 ? '(mặc định)' : '(chưa đánh giá)';
    return this.rules[this.lastWinner].displayName ?? `rule #${this.lastWinner}`;
  }
}

// --- Chọn một video trong số các video ALLOW --------------------------------------------------

export interface Candidate {
  id: string;
  /** Vị trí so với viewport (như getBoundingClientRect). */
  rect: { x: number; y: number; height: number };
  visiblePercentage: number;
}

const distanceToCenter = (c: Candidate, centerY: number) => Math.abs(c.rect.y + c.rect.height / 2 - centerY);

/**
 * So sánh của bản gốc: gần tâm màn hình hơn thì đứng trước. Nhưng nếu hai video chênh nhau
 * không quá nửa chiều cao (×1.05) thì coi là "hoà", xét tiếp phần trăm hiển thị, rồi tới toạ độ x.
 *
 * Cảnh báo: phép so sánh này không bắc cầu (A≈B, B≈C nhưng A<C), nên `sort` có thể cho thứ tự khác nhau
 * tuỳ trình duyệt. Xem `pickBestStable` cho bản không phụ thuộc sort.
 */
export function compareCandidates(centerY: number) {
  return (a: Candidate, b: Candidate): number => {
    const da = Math.floor(distanceToCenter(a, centerY));
    const db = Math.floor(distanceToCenter(b, centerY));
    const tieWindow = (Math.max(a.rect.height, b.rect.height) / 2) * 1.05;
    const tie = Math.abs(da - db) <= tieWindow;
    if (!tie && da !== db) return da < db ? -1 : 1;
    if (Math.abs(a.visiblePercentage - b.visiblePercentage) > 0.01) return a.visiblePercentage > b.visiblePercentage ? -1 : 1;
    // Bản gốc trả `b.x - a.x`: video nằm bên PHẢI đứng trước. Có thể là chủ ý (bố cục RTL?) hoặc nhầm dấu.
    return b.rect.x - a.rect.x;
  };
}

export function pickBest(candidates: Candidate[], viewportHeight: number): Candidate | null {
  return sortCandidates(candidates, viewportHeight, 'original')[0] ?? null;
}

const stableKey = (c: Candidate, center: number): [number, number, number] => [
  Math.floor(distanceToCenter(c, center) / Math.max(1, (c.rect.height / 2) * 1.05)),
  -Math.round(c.visiblePercentage * 100),
  c.rect.x,
];

/**
 * Xếp hạng ứng viên. 'original': sort bằng phép so sánh có vùng hoà của bản gốc.
 * 'stable' (bản viết lại): mỗi video một "điểm" cố định, so sánh theo thứ tự từ điển, nên luôn bắc cầu.
 * Điểm chính là khoảng cách tới tâm, làm tròn theo bước = nửa chiều cao video (tạo vùng hoà ổn định),
 * rồi tới phần trăm hiển thị, rồi tới x (trái trước).
 */
export function sortCandidates(candidates: Candidate[], viewportHeight: number, mode: 'original' | 'stable' = 'original'): Candidate[] {
  const center = viewportHeight / 2;
  if (mode === 'original') return [...candidates].sort(compareCandidates(center));
  return candidates
    .map((c) => ({ c, k: stableKey(c, center) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2])
    .map((x) => x.c);
}

export function pickBestStable(candidates: Candidate[], viewportHeight: number): Candidate | null {
  return sortCandidates(candidates, viewportHeight, 'stable')[0] ?? null;
}

/**
 * Bỏ qua ứng viên tốt nhất nếu nó không phải video đang phát, mà quyết định và vị trí của nó
 * chẳng đổi gì kể từ lần cập nhật trước (không có lý do mới để chuyển sang nó).
 * Ngoại lệ: chưa có video nào đang phát, chỉ có một ứng viên và phần trăm hiển thị của nó vừa đổi.
 * Bản gốc: `shouldSkipBestAutoplayVideo`.
 */
export interface BestInfo {
  id: string;
  prevDecision: Decision | null;
  decision: Decision;
  prevRect: Candidate['rect'] | null;
  rect: Candidate['rect'];
  prevVisible: number | null;
  visible: number;
}

export function shouldSkipBest(best: BestInfo | null, currentId: string | null, candidateCount: number): boolean {
  if (!best || best.id === currentId) return false;
  const sameRect = !!best.prevRect && best.prevRect.x === best.rect.x && best.prevRect.y === best.rect.y && best.prevRect.height === best.rect.height;
  const loneAndChanged = currentId == null && candidateCount === 1 && best.prevVisible !== best.visible;
  return best.prevDecision === best.decision && sameRect && !loneAndChanged;
}

/** Throttle đơn giản, có `cancel()`, dùng cho lượt chọn video khi cuộn (bản gốc: 200ms và 750ms). */
export function throttle<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastArgs: A | null = null;
  const run = () => {
    last = Date.now();
    timer = null;
    if (lastArgs) fn(...lastArgs);
    lastArgs = null;
  };
  const t = (...a: A) => {
    lastArgs = a;
    const wait = ms - (Date.now() - last);
    if (wait <= 0) run();
    else if (!timer) timer = setTimeout(run, wait);
  };
  t.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    lastArgs = null;
  };
  return t;
}
