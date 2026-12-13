/**
 * Sao chép chữ vào clipboard có đường lùi khi Clipboard API thất bại,
 * và một "clipboard phụ" kiểu Emacs: Ctrl+K cắt tới cuối dòng, Ctrl+Y dán lại.
 *
 * Viết lại từ ý tưởng của Clipboard (copy, copyAsync) và SecondaryClipboard
 * (cut, paste) trong code Facebook. SecondaryClipboard gốc làm việc trên
 * EditorState của Draft.js; ở đây làm trên chuỗi + vùng chọn của textarea.
 */

export interface CopyEnv {
  /** navigator.clipboard hoặc giả lập. */
  clipboard?: { writeText(text: string): Promise<void> } | null;
  /** Đường lùi đồng bộ (execCommand). Trả về true nếu chép được. */
  legacyCopy?: (text: string) => boolean;
}

export type CopyResult = 'clipboard-api' | 'exec-command' | 'failed';

/**
 * Thử Clipboard API trước, hỏng thì lùi về execCommand.
 *
 * Bản gốc (copyAsync) có writeText là trả thẳng promise của nó; writeText
 * reject khi trang không có focus hoặc bị chặn quyền thì người dùng nhận lỗi
 * luôn, dù đường execCommand ngay bên dưới có thể chạy được. Ở đây bắt lỗi
 * rồi thử tiếp.
 */
export async function copyText(text: string, env: CopyEnv = defaultEnv()): Promise<CopyResult> {
  if (env.clipboard && typeof env.clipboard.writeText === 'function') {
    try {
      await env.clipboard.writeText(text);
      return 'clipboard-api';
    } catch {
      // rơi xuống đường lùi
    }
  }
  if (env.legacyCopy && env.legacyCopy(text)) return 'exec-command';
  return 'failed';
}

function defaultEnv(): CopyEnv {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return {};
  return { clipboard: navigator.clipboard ?? null, legacyCopy: execCommandCopy };
}

/**
 * Chép bằng textarea tạm + document.execCommand('copy').
 *
 * Khác bản gốc ở ba chỗ:
 * - bản gốc chèn textarea vào cuối body rồi select(); select() đưa focus vào
 *   đó và trình duyệt có thể cuộn trang xuống đáy. Ở đây ghim textarea bằng
 *   position: fixed ở góc màn hình và dùng focus({ preventScroll: true });
 * - đặt readonly để iOS không bật bàn phím;
 * - trả focus và vùng chọn cũ về chỗ người dùng đang đứng.
 * Nhánh iOS giữ như bản gốc: chọn bằng Range rồi setSelectionRange(0, 999999),
 * vì select() trên iOS không chọn chữ trong textarea readonly.
 */
export function execCommandCopy(text: string): boolean {
  const active = document.activeElement as HTMLElement | null;
  const sel = document.getSelection();
  const saved = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;';
  document.body.appendChild(ta);
  let ok = false;
  try {
    ta.focus({ preventScroll: true });
    if (/iP(hone|ad|od)/.test(navigator.userAgent)) {
      const range = document.createRange();
      range.selectNodeContents(ta);
      sel?.removeAllRanges();
      sel?.addRange(range);
      ta.setSelectionRange(0, 999999);
    } else {
      ta.select();
    }
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    ta.remove();
    if (saved && sel) {
      sel.removeAllRanges();
      sel.addRange(saved);
    }
    active?.focus?.({ preventScroll: true });
  }
  return ok;
}

// ------------------------------------------------------------- clipboard phụ

export interface TextState {
  text: string;
  /** Vị trí theo đơn vị UTF-16, như selectionStart/selectionEnd. */
  start: number;
  end: number;
}

/**
 * Bộ nhớ cắt-dán riêng, không đụng clipboard hệ thống nên không cần quyền.
 * Bản gốc dùng MỘT biến ở cấp module cho cả trang: cắt ở ô bình luận này rồi
 * Ctrl+Y ở ô bình luận khác vẫn dán ra. Muốn tách theo ô thì tạo nhiều ring.
 */
export function createKillRing() {
  let buffer: string | null = null;

  /**
   * Ctrl+K:
   * - có vùng chọn: cắt vùng chọn;
   * - con trỏ giữa dòng: cắt tới cuối dòng (không lấy dấu xuống dòng);
   * - con trỏ ở cuối dòng: cắt đúng dấu xuống dòng, tức nối dòng sau lên;
   * - con trỏ ở cuối văn bản: không làm gì, buffer giữ nguyên.
   */
  function cut(s: TextState): TextState {
    let from = Math.min(s.start, s.end);
    let to = Math.max(s.start, s.end);
    if (from === to) {
      const nl = s.text.indexOf('\n', from);
      const lineEnd = nl === -1 ? s.text.length : nl;
      if (from === lineEnd) {
        if (nl === -1) return s;
        to = nl + 1;
      } else {
        to = lineEnd;
      }
    }
    buffer = s.text.slice(from, to);
    return { text: s.text.slice(0, from) + s.text.slice(to), start: from, end: from };
  }

  /** Ctrl+Y: thay vùng chọn bằng nội dung đã cắt. Chưa cắt gì thì giữ nguyên. */
  function paste(s: TextState): TextState {
    if (buffer == null) return s;
    const from = Math.min(s.start, s.end);
    const to = Math.max(s.start, s.end);
    const text = s.text.slice(0, from) + buffer + s.text.slice(to);
    const caret = from + buffer.length;
    return { text, start: caret, end: caret };
  }

  return { cut, paste, peek: () => buffer };
}

/**
 * Phím tắt theo kiểu macOS: Ctrl+K cắt, Ctrl+Y dán. Trên Windows/Linux,
 * Ctrl+Y vốn là "làm lại" nên bản gốc chỉ bật hai phím này trên macOS.
 */
export function killRingCommand(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }, isMac: boolean): 'cut' | 'paste' | null {
  if (!isMac || !e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return null;
  const k = e.key.toLowerCase();
  if (k === 'k') return 'cut';
  if (k === 'y') return 'paste';
  return null;
}
