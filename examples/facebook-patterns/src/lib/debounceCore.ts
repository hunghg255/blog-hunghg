/**
 * Debounce có hai chế độ, nhận bộ hẹn giờ từ ngoài vào.
 *
 * - Chế độ thường (chạy cuối): mỗi lần gọi huỷ hẹn giờ cũ và hẹn lại; hàm chạy một lần với đối số của lần gọi cuối,
 *   sau `wait` ms không có lần gọi nào.
 * - Chế độ chạy đầu (`leading`): lần gọi đầu chạy ngay, rồi mở một khoảng chặn. Mọi lần gọi trong khoảng chặn bị
 *   bỏ và kéo dài khoảng chặn thêm `wait` ms. Chỉ khi im lặng đủ `wait` ms thì lần gọi sau mới chạy. Bản gốc bỏ hẳn
 *   các lần gọi trong khoảng chặn; `trailing: true` (thêm so với bản gốc) chạy thêm lần cuối khi khoảng chặn kết thúc.
 * - `setTimer`/`clearTimer` thay được, để test bằng đồng hồ giả hoặc gắn vào lịch chạy riêng; `wrap` bọc callback
 *   (bản gốc bọc bằng TimeSlice để đo và gắn ngữ cảnh lỗi).
 * - `reset()` huỷ mọi thứ đang chờ. `isPending()` như bản gốc: còn hẹn giờ là `true`, kể cả khi chỉ đang trong
 *   khoảng chặn của chế độ chạy đầu (lúc đó không có gì sẽ chạy). `hasQueued()` cho biết có lần chạy nào đang chờ.
 * - `flush()` (thêm) chạy ngay lần đang chờ nếu có.
 *
 * Ý tưởng từ debounceCore của Facebook. Đây là bản viết lại.
 */

export interface DebounceOptions {
  leading?: boolean;
  trailing?: boolean;
  context?: unknown;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
  wrap?: (fn: () => void) => () => void;
}

export interface Debounced<A extends unknown[]> {
  (...args: A): void;
  reset(): void;
  isPending(): boolean;
  hasQueued(): boolean;
  flush(): void;
}

export function debounceCore<A extends unknown[]>(fn: (...args: A) => void, wait: number, o: DebounceOptions = {}): Debounced<A> {
  const setTimer = o.setTimer ?? ((f: () => void, ms: number) => setTimeout(f, ms));
  const clearTimer = o.clearTimer ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const wrap = o.wrap ?? ((f: () => void) => f);
  let timer: unknown = null;
  let ready = true;
  let queued: A | null = null;

  const run = (args: A) => fn.apply(o.context, args);

  function endWindow() {
    timer = null;
    ready = true;
    if (o.leading && queued) {
      const args = queued;
      queued = null;
      ready = false;
      run(args);
      timer = setTimer(wrap(endWindow), wait);
    }
  }

  const debounced = ((...args: A) => {
    if (o.leading) {
      if (!ready) {
        clearTimer(timer);
        if (o.trailing) queued = args;
        timer = setTimer(wrap(endWindow), wait);
        return;
      }
      ready = false;
      run(args);
      timer = setTimer(wrap(endWindow), wait);
      return;
    }
    debounced.reset();
    queued = args;
    timer = setTimer(
      wrap(() => {
        timer = null;
        const a = queued!;
        queued = null;
        run(a);
      }),
      wait,
    );
  }) as Debounced<A>;

  debounced.reset = () => {
    clearTimer(timer);
    timer = null;
    ready = true;
    queued = null;
  };
  debounced.isPending = () => timer != null;
  debounced.hasQueued = () => queued != null;
  debounced.flush = () => {
    if (!queued) return;
    const a = queued;
    debounced.reset();
    run(a);
  };
  return debounced;
}
