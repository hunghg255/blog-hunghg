/**
 * Đo cái giá của một thay đổi nhỏ trong danh sách dài, với từng mức cách ly CSS. Không phải kỹ thuật, chỉ là cái cân.
 */
export type Isolation = 'none' | 'contain' | 'auto';

export const isolationCss: Record<Isolation, string> = {
  none: '',
  contain: 'contain: layout style;',
  auto: 'content-visibility: auto; contain-intrinsic-size: auto 52px;',
};

/** ms để trình duyệt tính lại style và bố cục, ép ngay tại chỗ. */
export function layoutCost(list: HTMLElement, change: () => void) {
  void list.offsetHeight; // việc còn nợ từ trước không được tính vào
  const start = performance.now();
  change();
  void list.offsetHeight;
  return performance.now() - start;
}

/** ms từ lúc đổi tới lúc khung hình đó được luồng chính vẽ xong (style, bố cục, paint). */
export const frameCost = (change: () => void) =>
  new Promise<number>((resolve) => {
    requestAnimationFrame(() => {
      const start = performance.now();
      change();
      // gửi ngay trong requestAnimationFrame: tác vụ này chỉ tới lượt sau khi khung hiện tại đã vẽ xong
      const channel = new MessageChannel();
      channel.port1.onmessage = () => resolve(performance.now() - start);
      channel.port2.postMessage(0);
    });
  });

export const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];
