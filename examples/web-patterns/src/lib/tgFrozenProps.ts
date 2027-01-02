import { memo, useLayoutEffect, useRef, type FunctionComponent } from 'react';

/**
 * Giữ nguyên nội dung của thứ đang đóng, và không render nó khi đã đóng.
 * Theo ý tưởng useFrozenProps của Telegram Web A. Viết lại từ đầu cho React.
 */
export function useFrozenProps<T extends object>(props: T, frozen: boolean, freshKeys: readonly (keyof T)[] = []): T {
  const last = useRef(props);
  // ghi sau khi commit: một lần render bị React bỏ giữa chừng không được lọt vào đây
  useLayoutEffect(() => {
    if (!frozen) last.current = props;
  });
  if (!frozen) return props;
  const kept = { ...last.current };
  for (const key of freshKeys) kept[key] = props[key];
  return kept;
}

/** Đóng ở cả lần trước lẫn lần này thì bỏ qua luôn, khỏi gọi component. */
export function memoWhileClosed<P extends { isOpen: boolean }>(Component: FunctionComponent<P>) {
  return memo(Component, (before, after) => !before.isOpen && !after.isOpen);
}
