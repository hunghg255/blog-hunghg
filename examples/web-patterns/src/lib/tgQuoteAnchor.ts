/**
 * Tìm lại một đoạn trích sau khi văn bản gốc bị sửa, bắt đầu từ chỗ cũ rồi lan ra hai bên.
 * Theo ý tưởng MessageQuote::search_quote của TDLib. Viết lại từ đầu.
 */
export interface Quote {
  text: string;
  /** vị trí lúc trích, tính theo đơn vị UTF-16 như mọi chuỗi trong JavaScript */
  at: number;
}

/** Trả về vị trí gần chỗ cũ nhất, hoặc -1. Hai chỗ cách đều thì lấy chỗ đứng trước. */
export function findQuote(text: string, { text: quote, at }: Quote) {
  if (!quote || quote.length > text.length) return -1;
  const from = Math.max(0, Math.min(at, text.length - quote.length));
  // hai lần tìm của trình duyệt thay cho một vòng lặp thử từng vị trí
  const before = text.lastIndexOf(quote, from);
  // không cần nhìn xa hơn khoảng cách đã có ở phía trước
  const reach = before === -1 ? text.length : Math.min(text.length, from + (from - before) + quote.length);
  const window = text.slice(from, reach);
  const after = window.indexOf(quote);
  if (after === -1) return before;
  if (before === -1) return from + after;
  return from - before <= after ? before : from + after;
}

/** Đúng như bản gốc: thử từng vị trí, xen kẽ trái phải. Để đối chiếu kết quả. */
export function findQuoteByStep(text: string, { text: quote, at }: Quote) {
  const last = text.length - quote.length;
  if (!quote || last < 0) return -1;
  const from = Math.max(0, Math.min(at, last));
  for (let i = 0; from - i >= 0 || from + i <= last; i++) {
    if (from - i >= 0 && text.startsWith(quote, from - i)) return from - i;
    if (from + i <= last && text.startsWith(quote, from + i)) return from + i;
  }
  return -1;
}

/** Lấy đoạn đang bôi chọn, kèm số lần đoạn đó xuất hiện để biết có cần vị trí hay không. */
export function makeQuote(text: string, start: number, end: number): Quote & { copies: number } {
  const quote = text.slice(start, end);
  return { text: quote, at: start, copies: quote ? text.split(quote).length - 1 : 0 };
}
