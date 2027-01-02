import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * Giá trị đổi liên tục mà không kéo component render theo.
 * Theo ý tưởng util/signals.ts, useSignalEffect và useDerivedState của Telegram Web A. Viết lại từ đầu cho React.
 */
export type Signal<T> = (() => T) & { subscribe(listener: () => void): () => void };

export function createSignal<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const read = Object.assign(() => value, {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  }) as Signal<T>;
  const write = (next: T) => {
    if (Object.is(value, next)) return;
    value = next;
    // chép ra trước: listener có thể huỷ hoặc thêm đăng ký ngay trong lúc chạy
    for (const listener of [...listeners]) listener();
  };
  return [read, write] as const;
}

/** Signal sống cùng component. Đổi giá trị không làm component render lại. */
export function useSignal<T>(initial: T) {
  return useState(() => createSignal(initial))[0];
}

/** Chạy `effect` lúc gắn vào trang và mỗi lần signal đổi. Dùng để ghi thẳng vào DOM. */
export function useSignalEffect(signal: Signal<unknown>, effect: () => void) {
  const latest = useRef(effect);
  useLayoutEffect(() => {
    latest.current = effect;
  });
  useLayoutEffect(() => {
    const run = () => latest.current();
    run();
    return signal.subscribe(run);
  }, [signal]);
}

/** Chỉ render lại khi kết quả của `map` đổi. `map` phải trả giá trị so được bằng Object.is. */
export function useDerived<T, R extends string | number | boolean | null | undefined>(signal: Signal<T>, map: (value: T) => R) {
  const snapshot = () => map(signal());
  return useSyncExternalStore(signal.subscribe, snapshot, snapshot);
}
