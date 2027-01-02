/**
 * Tìm link bằng cách nhảy tới dấu chấm rồi mới nhìn sang hai bên.
 * Theo ý tưởng match_urls và match_mentions của TDLib (td/telegram/MessageEntity.cpp). Viết lại từ đầu, luật đơn giản hơn nhiều.
 */
export interface Found {
  start: number;
  end: number;
}

const isHost = (code: number) =>
  (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57) || code === 45 || code === 46 || code === 95 || code >= 0xc0;
const isSpace = (code: number) => code <= 32 || code === 0xa0 || code === 0x3000;
const BAD_TAIL = '.:;,(\'?!`")»';
const TLDS = new Set(['com', 'org', 'net', 'io', 'dev', 'me', 'vn', 'app', 'co', 'ai', 'info', 'edu', 'gov']);

export function findLinks(text: string): Found[] {
  const found: Found[] = [];
  /** không bao giờ lùi quá mốc này, nên mỗi ký tự bị xem tối đa vài lần */
  let floor = 0;
  for (let dot = text.indexOf('.'); dot !== -1; dot = text.indexOf('.', Math.max(floor, dot + 1))) {
    // dấu chấm cuối câu: loại ngay, không cần nhìn gì thêm
    if (dot + 1 === text.length || isSpace(text.charCodeAt(dot + 1))) continue;
    let start = dot;
    while (start > floor && isHost(text.charCodeAt(start - 1))) start--;
    let end = dot;
    while (end < text.length && isHost(text.charCodeAt(end))) end++;
    floor = end;
    while (end > dot && text[end - 1] === '.') end--;
    const host = text.slice(start, end);
    if (start === dot || !TLDS.has(host.slice(host.lastIndexOf('.') + 1).toLowerCase())) continue;
    if (text[start - 1] === '@') continue; // email, để bước khác lo

    const scheme = /https?:\/\/$/i.exec(text.slice(Math.max(0, start - 8), start));
    if (scheme) start -= scheme[0].length;
    const port = /^:\d{1,5}(?!\d)/.exec(text.slice(end, end + 7));
    if (port) end += port[0].length;
    if ('/?#'.includes(text[end] || ' ')) {
      while (end < text.length && !isSpace(text.charCodeAt(end)) && !'<>"«»'.includes(text[end])) end++;
      while (BAD_TAIL.includes(text[end - 1])) end--;
    }
    floor = Math.max(floor, end);
    found.push({ start, end });
  }
  return found;
}

/** Nhắc tên: nhảy tới từng dấu @. */
export function findMentions(text: string): Found[] {
  const found: Found[] = [];
  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
    if (at && /[\p{L}\p{N}_]/u.test(text[at - 1])) continue; // email
    const name = /^[a-z0-9_]{2,32}(?![\p{L}\p{N}_])/iu.exec(text.slice(at + 1, at + 35));
    if (name) found.push({ start: at, end: at + 1 + name[0].length });
  }
  return found;
}

/** Cách quen: một regex thử ở mọi ký tự. Để so sánh. */
export const LINK_REGEX = /(?:https?:\/\/)?(?:[\w\u00c0-\uffff-]+\.)+(?:com|org|net|io|dev|me|vn|app|co|ai|info|edu|gov)(?![\w\u00c0-\uffff-])(?::\d{1,5})?(?:[/?#][^\s<>"«»]*)?/gi;
export const findLinksByRegex = (text: string): Found[] => Array.from(text.matchAll(LINK_REGEX), (m) => ({ start: m.index, end: m.index + m[0].length }));
