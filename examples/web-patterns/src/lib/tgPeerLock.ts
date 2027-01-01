/**
 * Biết bên kia đã chết mà không cần ping, theo ý tưởng khoá sự sống trong Telegram Web K
 * (lib/superMessagePort.ts). Viết lại từ đầu.
 *
 * Bên A giữ một Web Lock suốt đời mình và nói tên khoá cho bên B. Bên B xin đúng khoá đó: trình duyệt chỉ trao
 * khi A đã nhả, tức là A đã đóng, tải lại, bị sập hoặc bị terminate().
 */
type Locks = Pick<LockManager, 'request' | 'query'>;

/** Gọi ở bên cần được theo dõi. Trả về tên khoá để gửi cho bên kia, và hàm tự nhả. */
export function holdLifeLock(name = `life-${crypto.randomUUID()}`, locks: Locks = navigator.locks) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  // không await: khoá được giữ tới khi `held` xong, hoặc tới khi trang/worker này biến mất
  void locks.request(name, () => held);
  return { name, release };
}

export interface WatchOptions {
  locks?: Locks;
  /** chờ tối đa chừng này để thấy khoá xuất hiện */
  appearMs?: number;
  signal?: AbortSignal;
}

/**
 * Gọi ở bên theo dõi. Xong khi bên kia không còn.
 *
 * Bẫy chính: xin khoá TRƯỚC khi bên kia kịp xin thì được trao ngay, và ta tưởng bên kia đã chết.
 * Vì vậy phải thấy tên khoá trong query() rồi mới xin.
 */
export async function waitForPeerGone(name: string, options: WatchOptions = {}): Promise<'gone' | 'never-seen'> {
  const { locks = navigator.locks, appearMs = 5000, signal } = options;
  const deadline = Date.now() + appearMs;
  for (let delay = 20; ; delay = Math.min(delay * 2, 500)) {
    const { held = [], pending = [] } = await locks.query();
    signal?.throwIfAborted();
    if ([...held, ...pending].some((lock) => lock.name === name)) break;
    if (Date.now() >= deadline) return 'never-seen';
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  await locks.request(name, signal ? { signal } : {}, () => {});
  return 'gone';
}
