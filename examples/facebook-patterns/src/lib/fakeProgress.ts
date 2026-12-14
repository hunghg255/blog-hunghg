/**
 * Thanh tiến trình "giả" cho việc không báo được phần trăm, và định dạng dung lượng tệp.
 *
 * Viết lại từ ý tưởng của fakeProgress và formatFileSize trong code Facebook.
 *
 * fakeProgress: cứ 150 tới 500 ms (ngẫu nhiên) lại tính
 *   p = 0.98 * (1 - exp(-t / (2 * T)))
 * với T là thời gian dự kiến (giây). Thanh chạy nhanh lúc đầu, chậm dần, không bao
 * giờ chạm 98%. Khi việc thật xong, người gọi tự nhảy lên 100%.
 */

export const CAP = 0.98;

/** Tiến độ giả tại thời điểm elapsedMs, với thời gian dự kiến expectedSec. */
export function fakeProgressAt(elapsedMs: number, expectedSec: number, cap = CAP): number {
  if (expectedSec <= 0) return cap;
  return cap * (1 - Math.exp(-elapsedMs / (2 * expectedSec * 1000)));
}

/** Thời điểm (ms) đường cong đạt mức p; Infinity nếu p >= cap. */
export function timeToReach(p: number, expectedSec: number, cap = CAP): number {
  if (p >= cap) return Infinity;
  return -2 * expectedSec * 1000 * Math.log(1 - p / cap);
}

/**
 * Trộn một giai đoạn không đo được với các bước đếm được, như AdsDraftPublishUIStore:
 * giai đoạn khởi tạo (tiến độ giả, 0 tới 1) được tính là một phần trong total + 1 phần,
 * mỗi mục đã xong là một phần. Thanh không đứng im lúc đầu, cũng không chạy vượt việc thật.
 */
export function blendProgress(phase: number, done: number, total: number): number {
  if (total < 0) return 0;
  return Math.min(1, (Math.min(Math.max(phase, 0), 1) + Math.min(Math.max(done, 0), total)) / (total + 1));
}

export interface FakeProgressOptions {
  expectedSec: number;
  onProgress: (p: number, elapsedMs: number) => void;
  /**
   * 'scheduled' giống bản gốc: thời gian là tổng các khoảng đã hẹn, nên tab chạy nền
   * (setTimeout bị bóp xuống 1 lần/giây hoặc thưa hơn) thì thanh chạy chậm hơn thật.
   * 'wall' đọc đồng hồ, nên quay lại tab thấy thanh nhảy đúng chỗ.
   */
  clock?: 'scheduled' | 'wall';
  minStepMs?: number;
  maxStepMs?: number;
  random?: () => number;
  now?: () => number;
}

export interface FakeProgressHandle {
  stop(): void;
  /** Việc thật xong: báo 1 một lần rồi dừng. Bản gốc không có, người gọi tự lo. */
  complete(): void;
}

export function startFakeProgress(o: FakeProgressOptions): FakeProgressHandle {
  const min = o.minStepMs ?? 150;
  const max = o.maxStepMs ?? 500;
  const random = o.random ?? Math.random;
  const now = o.now ?? (() => performance.now());
  const clock = o.clock ?? 'wall';
  const t0 = now();
  let scheduled = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;

  const tick = () => {
    const elapsed = clock === 'wall' ? now() - t0 : scheduled;
    o.onProgress(fakeProgressAt(elapsed, o.expectedSec), elapsed);
    schedule();
  };
  const schedule = () => {
    if (done) return;
    const step = random() * (max - min) + min;
    scheduled += step;
    timer = setTimeout(tick, step);
  };
  schedule();

  return {
    stop() {
      done = true;
      clearTimeout(timer);
    },
    complete() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      o.onProgress(1, clock === 'wall' ? now() - t0 : scheduled);
    },
  };
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB'] as const;

/**
 * Chép đúng thuật toán bản gốc (bỏ phần dịch fbt) để demo thấy chỗ gãy:
 * - 0 < |n| < 1: log âm, chỉ số -1, gọi hàm undefined nên ném TypeError;
 * - n >= 1024^7: chỉ số 7, vượt mảng, cũng ném;
 * - làm tròn sau khi chia nên 1023.999 KB ra "1024 KB" thay vì "1 MB".
 */
export function formatFileSizeLegacy(n: number | null | undefined): string | null {
  if (n == undefined) return null;
  const fns = UNITS.map((u) => (v: number) => `${v} ${u}`);
  if (n === 0) return fns[0](0);
  const b = Math.floor(Math.log(Math.abs(n)) / Math.log(1024));
  const v = Math.round((n / Math.pow(1024, b)) * 100) / 100;
  return fns[b](v);
}

export interface FileSizeOptions {
  locale?: string;
  maximumFractionDigits?: number;
  /** 1024 (KiB kiểu Windows, như bản gốc) hoặc 1000 (kB kiểu macOS, chuẩn SI). */
  base?: 1024 | 1000;
}

/** Bản sửa: kẹp chỉ số, làm tròn trước rồi mới chọn đơn vị, số theo locale. */
export function formatFileSize(n: number, opts: FileSizeOptions = {}): string {
  const base = opts.base ?? 1024;
  const digits = opts.maximumFractionDigits ?? 2;
  const nf = new Intl.NumberFormat(opts.locale, { maximumFractionDigits: digits });
  if (!Number.isFinite(n)) return '?';
  const abs = Math.abs(n);
  if (abs < base) return `${nf.format(Math.round(n))} B`;
  let i = Math.min(Math.floor(Math.log(abs) / Math.log(base)), UNITS.length - 1);
  const scale = 10 ** digits;
  let v = Math.round((n / base ** i) * scale) / scale;
  // 1023.999 KB làm tròn thành 1024 KB: đẩy lên đơn vị kế tiếp.
  if (Math.abs(v) >= base && i < UNITS.length - 1) {
    i++;
    v = Math.round((n / base ** i) * scale) / scale;
  }
  return `${nf.format(v)} ${UNITS[i]}`;
}
