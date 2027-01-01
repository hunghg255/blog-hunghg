/**
 * Gộp các lớp hoà trộn đắt tiền thành một ảnh khi chúng đứng yên, và trả lại lớp thật ngay khi có gì chuyển động.
 * Theo ý tưởng cachePattern.ts của Telegram Web K. Viết lại từ đầu.
 */
export interface BakeOptions {
  /** các lớp thật, sẽ bị ẩn khi có ảnh gộp */
  layers: HTMLElement[];
  /** vẽ kết quả hoà trộn vào canvas */
  paint(ctx: CanvasRenderingContext2D, width: number, height: number): void;
  /** phải yên bao lâu mới gộp */
  quietMs?: number;
  /** trên mức này thì thôi, giữ lớp thật: mỗi điểm ảnh tốn 4 byte */
  maxBytes?: number;
  onSwitch?(baked: boolean): void;
}

export function bakeWhenStill({ layers, paint, quietMs = 2000, maxBytes = 32 * 1024 * 1024, onSwitch }: BakeOptions) {
  const last = layers[layers.length - 1];
  const canvas = document.createElement('canvas');
  canvas.className = 'baked-layer';
  let timer = 0;
  let idle = 0;

  const live = () => {
    if (!canvas.isConnected) return;
    for (const layer of layers) layer.style.visibility = '';
    canvas.remove();
    canvas.width = canvas.height = 0; // trả bộ nhớ ngay, không đợi dọn rác
    onSwitch?.(false);
  };

  const bake = () => {
    const width = Math.round(last.clientWidth * devicePixelRatio);
    const height = Math.round(last.clientHeight * devicePixelRatio);
    if (!width || !height || width * height * 4 > maxBytes) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    paint(ctx, width, height);
    // gắn ảnh và ẩn lớp thật trong cùng một nhịp, nên không có khung hình nào trống
    last.after(canvas);
    for (const layer of layers) layer.style.visibility = 'hidden';
    onSwitch?.(true);
  };

  const cancel = () => {
    clearTimeout(timer);
    if ('cancelIdleCallback' in window) cancelIdleCallback(idle);
  };
  /** Gọi ở MỌI lần nội dung hoặc kích thước của lớp đổi. */
  const changed = () => {
    cancel();
    live();
    timer = window.setTimeout(() => {
      if ('requestIdleCallback' in window) idle = requestIdleCallback(bake);
      else bake(); // Safari
    }, quietMs);
  };

  changed();
  return {
    changed,
    dispose() {
      cancel();
      live();
    },
  };
}
