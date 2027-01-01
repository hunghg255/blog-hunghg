/**
 * Mang khoá giải mã qua đúng một lần tải lại trang mà không để nó nằm lại trên đĩa. Ý tưởng từ Telegram Web K
 * (lib/passcode/keyHandoff.ts). Viết lại từ đầu.
 *
 * Khoá suy ra từ mật mã chỉ sống trong bộ nhớ. Đổi tài khoản thì trang tải lại và khoá mất. Hỏi lại mật mã thì
 * phiền, ghi khoá vào localStorage thì hỏng cả việc mã hoá. Lời giải: sessionStorage, dùng một lần, có hạn,
 * và vô hiệu nếu trong lúc đó app đã bị khoá.
 */
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface HandoffOptions {
  /** chỉ của tab này, mất khi đóng tab */
  tabStore?: Store;
  /** chung cho mọi tab, chỉ giữ một con số đếm, không giữ khoá */
  siteStore?: Store;
  ttlMs?: number;
  now?: () => number;
}

const HANDOFF_KEY = 'demo-key-handoff';
const LOCKS_KEY = 'demo-lock-count';

export type TakeResult = { key: string } | { key: undefined; reason: 'none' | 'expired' | 'locked-meanwhile' };

export function createKeyHandoff({
  tabStore = sessionStorage,
  siteStore = localStorage,
  ttlMs = 15_000,
  now = () => Date.now(),
}: HandoffOptions = {}) {
  const countLocks = () => siteStore.getItem(LOCKS_KEY) ?? '0';
  return {
    /** Gọi ngay trước location.reload(). */
    give(base64Key: string) {
      tabStore.setItem(HANDOFF_KEY, [now(), countLocks(), base64Key].join(':'));
    },

    /**
     * Gọi SỚM NHẤT có thể khi trang khởi động, kể cả khi chưa cần tới khoá. Xoá trước rồi mới xét:
     * khoá hợp lệ hay không thì cũng không được nằm lại.
     */
    take(): TakeResult {
      const raw = tabStore.getItem(HANDOFF_KEY);
      tabStore.removeItem(HANDOFF_KEY);
      if (!raw) return { key: undefined, reason: 'none' };
      const [writtenAt, locks, key] = raw.split(':');
      const age = now() - Number(writtenAt);
      // age âm: đồng hồ máy vừa bị chỉnh lùi, không tin được nữa
      if (!key || !(age >= 0 && age < ttlMs)) return { key: undefined, reason: 'expired' };
      if (locks !== countLocks()) return { key: undefined, reason: 'locked-meanwhile' };
      return { key };
    },

    /** Gọi khi người dùng khoá app, ở bất kỳ tab nào. Mọi khoá đang trên đường đi đều thành vô hiệu. */
    noteLocked() {
      tabStore.removeItem(HANDOFF_KEY);
      siteStore.setItem(LOCKS_KEY, String(Number(countLocks()) + 1));
    },
  };
}

// ---------------------------------------------------------------- Khoá từ mật mã

const ITERATIONS = 310_000;
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export async function deriveKey(passcode: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    true, // phải cho xuất ra thì mới bàn giao được
    ['encrypt', 'decrypt'],
  );
}

export async function exportKey(key: CryptoKey) {
  return toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
}

export const importKey = (base64: string) =>
  crypto.subtle.importKey('raw', fromBase64(base64), 'AES-GCM', true, ['encrypt', 'decrypt']);

export async function encryptText(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // mỗi lần mã hoá một iv mới, không bao giờ dùng lại
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return `${toBase64(iv)}.${toBase64(new Uint8Array(data))}`;
}

/** Sai khoá thì AES-GCM ném lỗi, nên không cần lưu thêm gì để kiểm tra mật mã. */
export async function decryptText(key: CryptoKey, sealed: string) {
  const [iv, data] = sealed.split('.').map(fromBase64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data));
}
