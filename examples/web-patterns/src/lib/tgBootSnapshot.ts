/**
 * Chụp lại một phần giao diện để lần mở sau hiện ngay, theo ý tưởng của Telegram Web K (lib/bootSnapshot).
 * Viết lại từ đầu, rút gọn. Phần quan trọng nhất là checkSnapshot: khi nào KHÔNG được dùng bản chụp.
 */
export const SNAPSHOT_FORMAT = 1;
export const MAX_SNAPSHOT_HTML = 400_000;

/** Những thứ bản chụp phụ thuộc vào. Khác một món là bản chụp sai. */
export interface SnapshotEnv {
  version: string;
  userId: string;
  width: number;
  height: number;
  dpr: number;
  theme: string;
  /** app đang đặt mật khẩu khoá: không hiện nội dung trước khi mở khoá */
  locked: boolean;
}

export interface SnapshotRecord extends Omit<SnapshotEnv, 'locked'> {
  format: number;
  html: string;
}

export type SnapshotReject = 'none' | 'format' | 'locked' | 'version' | 'account' | 'layout' | 'theme';

export function checkSnapshot(record: SnapshotRecord | undefined, env: SnapshotEnv): SnapshotReject | 'ok' {
  if (!record) return 'none';
  if (record.format !== SNAPSHOT_FORMAT || typeof record.html !== 'string') return 'format';
  if (record.html.length > MAX_SNAPSHOT_HTML) return 'format';
  if (env.locked) return 'locked';
  if (record.version !== env.version) return 'version';
  if (!env.userId || record.userId !== env.userId) return 'account';
  if (record.width !== env.width || record.dpr !== env.dpr) return 'layout';
  // cửa sổ thấp hơn lúc chụp thì chỉ thấy ít dòng hơn; cao hơn thì lòi khoảng trống ở dưới
  if (env.height > record.height) return 'layout';
  if (record.theme !== env.theme) return 'theme';
  return 'ok';
}

/** Lý do nào nghĩa là bản chụp không bao giờ dùng lại được, nên xoá luôn. */
export const shouldDelete = (reason: SnapshotReject | 'ok') =>
  reason === 'format' || reason === 'version' || reason === 'account' || reason === 'locked';

const ALLOWED_TAGS = new Set(['DIV', 'SPAN', 'B', 'SMALL', 'UL', 'LI', 'P']);
const ALLOWED_STYLES = ['background-color', 'width', 'height', 'color'];

/**
 * Dựng lại cây DOM chỉ từ những gì nằm trong danh sách cho phép. Chạy ở CẢ hai đầu: lúc lưu, và lúc đọc ra,
 * vì thứ nằm trong localStorage có thể đã bị sửa.
 */
export function sanitizeSnapshot(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = html; // nội dung template không chạy script, không tải ảnh
  const out = document.createDocumentFragment();

  const copy = (from: Node, to: Node, depth: number) => {
    if (depth > 32) return;
    for (const child of from.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        to.appendChild(document.createTextNode(child.textContent ?? ''));
      } else if (child instanceof HTMLElement && ALLOWED_TAGS.has(child.tagName)) {
        const clean = document.createElement(child.tagName);
        if (/^[\w\s-]{1,200}$/.test(child.className)) clean.className = child.className;
        for (const property of ALLOWED_STYLES) {
          const value = child.style.getPropertyValue(property);
          if (value && !/url\(/i.test(value)) clean.style.setProperty(property, value);
        }
        to.appendChild(clean);
        copy(child, clean, depth + 1);
      }
    }
  };
  copy(template.content, out, 0);
  return out;
}

export function serializeSnapshot(element: HTMLElement) {
  const holder = document.createElement('div');
  holder.appendChild(sanitizeSnapshot(element.innerHTML));
  return holder.innerHTML;
}
