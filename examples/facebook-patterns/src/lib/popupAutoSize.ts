/**
 * Cửa sổ popup (đăng nhập, thanh toán, cấp quyền) mở giữa cửa sổ cha, rồi tự đổi kích thước theo
 * nội dung bên trong.
 *
 * - `popupFeatures`: tính `left`/`top` để popup nằm giữa theo chiều ngang và hơi cao hơn giữa theo
 *   chiều dọc (chia khoảng trống cho 2.5 thay vì 2), luôn kèm `scrollbars`.
 * - `resizeDelta`: so kích thước tài liệu (lấy max với lớp phủ trên cùng nếu có) với viewport.
 *   Chiều cao: giãn và co (co tắt được bằng `allowShrink: false`). Chiều rộng: chỉ giãn, và chỉ khi
 *   thiếu hơn 1px. Khi giãn ngang, dời cửa sổ sang trái nửa phần giãn để vẫn nằm giữa.
 * - `startAutoSize`: kiểm tra mỗi `intervalMs` (bản gốc 100ms) rồi gọi `resizeBy`/`moveBy`.
 *   Trả về hàm dừng (bản gốc không bao giờ dừng, và gọi init hai lần là hai interval).
 *
 * `widthShrink: 'facebook'` giữ đúng hành vi bản gốc: chiều rộng không bao giờ co, kể cả khi bật
 * tuỳ chọn được cho là cho phép co. `'allow'` cho phép co ngang như co dọc.
 *
 * Ý tưởng từ Popup và PopupWindow của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface Size {
  width: number;
  height: number;
}

export interface OpenerGeometry {
  screenX: number;
  screenY: number;
  outerWidth: number;
  outerHeight: number;
}

/** Chuỗi features cho window.open, đặt popup giữa cửa sổ cha. */
export function popupFeatures(size: Partial<Size>, opener?: OpenerGeometry): string {
  const f: string[] = [];
  if (size.width) f.push(`width=${size.width}`);
  if (size.height) f.push(`height=${size.height}`);
  if (opener && size.width && size.height) {
    const left = Math.floor(opener.screenX + (opener.outerWidth - size.width) / 2);
    const top = Math.floor(opener.screenY + (opener.outerHeight - size.height) / 2.5);
    f.push(`left=${left}`, `top=${top}`);
  }
  f.push('scrollbars');
  return f.join(',');
}

export interface DeltaInput {
  viewport: Size;
  document: Size;
  /** Kích thước lớp phủ trên cùng (đã cộng margin/border/padding), nếu có. */
  layer?: Size | null;
  allowShrink?: boolean;
  widthShrink?: 'facebook' | 'allow';
}

export interface Delta {
  dw: number;
  dh: number;
  /** Bao nhiêu pixel dời cửa sổ theo chiều ngang (âm = sang trái). */
  moveX: number;
}

export function resizeDelta(input: DeltaInput): Delta {
  const content = { ...input.document };
  if (input.layer) {
    content.width = Math.max(content.width, input.layer.width);
    content.height = Math.max(content.height, input.layer.height);
  }
  let dh = content.height - input.viewport.height;
  let dw = content.width - input.viewport.width;
  const allowShrink = input.allowShrink ?? true;
  if (input.widthShrink === 'allow') {
    // chỉ bỏ qua dao động nhỏ hơn 1px theo cả hai chiều
    if (Math.abs(dw) <= 1) dw = 0;
    if (!allowShrink && dw < 0) dw = 0;
  } else {
    // bản gốc: dw > 1 ? dw : 0, nên mọi giá trị âm (muốn co) đều thành 0
    dw = dw > 1 ? dw : 0;
  }
  if (!allowShrink && dh < 0) dh = 0;
  return { dw, dh, moveX: dw ? dw / -2 : 0 };
}

export interface AutoSizeOptions {
  intervalMs?: number;
  /**
   * Cách đo chiều cao nội dung. `'scroll'` (scrollHeight của tài liệu) không bao giờ nhỏ hơn
   * viewport, nên với nó popup chỉ giãn chứ không co. `'offsetHeight'` (của body) thì co được.
   * Bản gốc cũng có đúng hai lựa chọn này, mặc định là kiểu đo theo scroll.
   */
  strategy?: 'scroll' | 'offsetHeight';
  allowShrink?: boolean;
  widthShrink?: 'facebook' | 'allow';
  /** Đo lớp phủ trên cùng, nếu trang có dialog nổi cao hơn tài liệu. */
  measureLayer?: () => Size | null;
  onResize?: (d: Delta) => void;
}

/** Tự đổi kích thước `win` theo nội dung. Gọi hàm trả về để dừng. */
export function startAutoSize(win: Window, opts: AutoSizeOptions = {}): () => void {
  const tick = () => {
    const doc = win.document.documentElement;
    const height = opts.strategy === 'offsetHeight' ? (win.document.body?.offsetHeight ?? 0) : doc.scrollHeight;
    const d = resizeDelta({
      viewport: { width: win.innerWidth, height: win.innerHeight },
      document: { width: doc.scrollWidth, height },
      layer: opts.measureLayer?.() ?? null,
      allowShrink: opts.allowShrink,
      widthShrink: opts.widthShrink,
    });
    if (!d.dw && !d.dh) return;
    try {
      win.resizeBy(d.dw, d.dh);
      if (d.moveX) win.moveBy(d.moveX, 0);
      opts.onResize?.(d);
    } catch {
      // trình duyệt có thể chặn resizeBy (tab thường, không phải popup): bỏ qua như bản gốc
    }
  };
  const id = win.setInterval(tick, opts.intervalMs ?? 100);
  return () => win.clearInterval(id);
}
