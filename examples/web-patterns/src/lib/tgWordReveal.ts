/**
 * Hiện chữ mới theo từng từ khi AI viết lại một đoạn văn, mà chữ thật vẫn nằm yên trong ô soạn. Ý tưởng từ
 * Telegram Web A (components/common/helpers/aiRewriteReveal.ts). Viết lại từ đầu, hiệu ứng và số đo riêng.
 *
 * Cách làm: đo chỗ đứng của từng từ bằng Range, vẽ một lớp phủ gồm các <span> đặt đúng chỗ đó, chạy animation
 * trên lớp phủ, xong thì gỡ. Chữ thật chỉ bị làm trong suốt trong lúc ấy.
 */
export interface Piece {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Nhiều từ quá thì gộp theo dòng: vài trăm lớp animation cùng lúc là quá nặng. */
export const MAX_WORDS = 60;

export function mergeByLine(pieces: readonly Piece[]): Piece[] {
  const lines: Piece[] = [];
  for (const piece of pieces) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.top - piece.top) < 1) {
      last.text += ` ${piece.text}`;
      last.width = piece.left + piece.width - last.left;
    } else {
      lines.push({ ...piece });
    }
  }
  return lines;
}

/**
 * Lịch chạy: tổng thời gian cố định, nên đoạn dài thì các từ chồng lên nhau nhiều hơn
 * chứ không bắt người dùng chờ lâu hơn.
 */
export function planDelays(count: number, spreadMs = 700) {
  const gap = count > 1 ? spreadMs / (count - 1) : 0;
  return Array.from({ length: count }, (_, i) => Math.round(i * gap));
}

/** Toạ độ trả về tính từ góc trong (sau viền) của `host`, đúng gốc mà `position: absolute; inset: 0` dùng. */
export function measureWords(root: HTMLElement, host: HTMLElement): Piece[] {
  const hostRect = host.getBoundingClientRect();
  const originLeft = hostRect.left + host.clientLeft;
  const originTop = hostRect.top + host.clientTop;
  const pieces: Piece[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (const match of node.data.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      // từ dài bị bẻ giữa dòng có nhiều hình chữ nhật: lấy hình đầu, đủ tốt cho một hiệu ứng ngắn
      const rect = range.getClientRects()[0];
      if (!rect?.width) continue;
      pieces.push({
        text: match[0],
        left: rect.left - originLeft,
        top: rect.top - originTop,
        width: rect.width,
        height: rect.height,
      });
    }
  }
  return pieces;
}

const WORD_MS = 260;

/**
 * Gọi NGAY SAU khi chữ mới đã nằm trong `root`, trước khi trình duyệt vẽ (useLayoutEffect).
 * `host` là nơi đặt lớp phủ, phải có position khác static. Mặc định là phần tử cha.
 */
export function revealWords(
  root: HTMLElement,
  { host = root.parentElement ?? root, spreadMs = 700, maxWords = MAX_WORDS } = {},
) {
  const words = measureWords(root, host);
  const pieces = words.length <= maxWords ? words : mergeByLine(words);
  const delays = planDelays(pieces.length, spreadMs);

  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true'); // trình đọc màn hình chỉ đọc chữ thật
  layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;color:var(--text)';
  for (const [i, piece] of pieces.entries()) {
    const span = document.createElement('span');
    span.textContent = piece.text;
    span.style.cssText = `position:absolute;white-space:pre;left:${piece.left}px;top:${piece.top}px;height:${piece.height}px;line-height:${piece.height}px`;
    span.animate(
      [
        { opacity: 0, filter: 'blur(6px)', transform: 'translateY(4px)' },
        { opacity: 1, filter: 'blur(0)', transform: 'none' },
      ],
      { duration: WORD_MS, delay: delays[i], easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'both' },
    );
    layer.appendChild(span);
  }
  // làm trong suốt thay vì visibility: hidden, để con trỏ và vùng chọn vẫn hoạt động
  root.style.color = 'transparent';
  host.appendChild(layer);

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    layer.remove();
    root.style.color = '';
  };
  const timer = setTimeout(finish, (delays[delays.length - 1] ?? 0) + WORD_MS);
  return { finish, pieces: pieces.length };
}
