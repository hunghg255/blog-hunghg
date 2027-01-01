/**
 * Ước lượng xem cần render bao nhiêu tin để lấp đầy màn hình đầu, rồi render đúng chừng đó trước. Theo ý tưởng
 * của Telegram Web K (components/chat/firstScreenHistory.ts). Viết lại từ đầu, rút gọn.
 *
 * Nguyên tắc: chỉ được ước lượng THẤP hơn chiều cao thật. Đoán thấp thì render dư vài tin, không sao.
 * Đoán cao thì hở một khoảng trống, người dùng thấy ngay.
 */
export interface ChatMessage {
  id: number;
  text: string;
  photo?: { width: number; height: number };
  /** các ảnh cùng album chung một số, vẽ thành một khối, không được cắt đôi */
  albumId?: number;
}

export interface TextMetrics {
  lineHeight: number;
  lineWidth: number;
  /** đo bề rộng một đoạn chữ, thường bằng canvas measureText */
  measure: (text: string) => number;
}

const PHOTO_MAX = 240;
const ALBUM_TILE = 120;

export function estimateHeight(message: ChatMessage, metrics: TextMetrics) {
  let height = 0;
  if (message.text) {
    for (const paragraph of message.text.split('\n')) {
      // Ngắt dòng thật theo từ chỉ có thể nhiều dòng hơn. Cộng bề rộng một dấu cách vào mỗi dòng, vì dấu cách
      // ở cuối dòng được tràn ra ngoài: "aaaa bbbb" vừa khít hai dòng dù tổng bề rộng lớn hơn hai dòng.
      const lines = Math.max(1, Math.ceil(metrics.measure(paragraph) / (metrics.lineWidth + metrics.measure(' '))));
      height += lines * metrics.lineHeight;
    }
  }
  if (message.photo) {
    const { width, height: photoHeight } = message.photo;
    const scaled = Math.min(photoHeight, (photoHeight * PHOTO_MAX) / width, PHOTO_MAX);
    height += message.albumId === undefined ? scaled : Math.min(scaled, ALBUM_TILE);
  }
  return height;
}

export interface FirstScreenOptions {
  /** chiều cao khung nhìn */
  viewport: number;
  /** render dư chừng này mỗi phía để cuộn nhẹ không thấy trống */
  margin?: number;
  /** tin cần thấy, và nó nằm ở đâu trong khung nhìn. Bỏ trống: tin mới nhất nằm sát đáy */
  target?: { index: number; offsetTop: number };
}

/**
 * `messages` xếp từ cũ tới mới. Trả về khoảng [from, to] (gồm cả hai đầu) cần render trước.
 */
export function pickFirstScreen(
  messages: readonly ChatMessage[],
  heightOf: (message: ChatMessage) => number,
  { viewport, margin = 300, target }: FirstScreenOptions,
): { from: number; to: number } {
  if (!messages.length) return { from: 0, to: -1 };
  const anchor = target?.index ?? messages.length - 1;
  const anchorHeight = heightOf(messages[anchor]);
  const needAbove = target ? target.offsetTop : viewport - anchorHeight;
  const needBelow = target ? viewport - target.offsetTop - anchorHeight : 0;

  const walk = (step: 1 | -1, need: number) => {
    let index = anchor;
    let filled = 0;
    while (filled < need + margin && messages[index + step]) {
      index += step;
      filled += heightOf(messages[index]);
    }
    // không cắt đôi album
    const { albumId } = messages[index];
    while (albumId !== undefined && messages[index + step]?.albumId === albumId) index += step;
    return { index, missing: Math.max(0, need - filled) };
  };

  let below = walk(1, needBelow);
  // hết tin ở một phía thì danh sách bị đẩy về phía đó, phía kia phải lấp thêm
  const above = walk(-1, needAbove + below.missing);
  if (above.missing > 0) below = walk(1, needBelow + above.missing);
  return { from: above.index, to: below.index };
}
