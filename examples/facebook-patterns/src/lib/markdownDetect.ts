/**
 * Đoán xem người dùng có đang viết markdown không, viết lại từ textProbablyWritingMarkdown của Facebook.
 *
 * Facebook dùng nó ở hai chỗ:
 *   - Khi gửi bình luận: không chọn kiểu định dạng mà chữ "trông như markdown" thì gửi kèm
 *     formatting_style = MARKDOWN để server hiển thị có định dạng.
 *   - Khi đăng bài: hỏi người dùng một lần "có muốn bật markdown không?" trước khi đăng.
 *
 * Cách làm: chỉ xét 1000 ký tự đầu, rồi thử lần lượt các regex rẻ, gặp cái nào khớp thì dừng.
 * Bản gốc còn một loạt regex chỉ chạy cho nhân viên (mã diff, task nội bộ), ở đây bỏ.
 *
 * Bộ 'legacy' giữ đúng các luật công khai của bản gốc. Bộ 'strict' sửa vài luật hay khớp nhầm
 * với văn bản tiếng Việt thường ngày ("-5 độ", "+84 9...", ">.<").
 */

export interface Rule {
  name: string;
  re: RegExp;
  /** Số lần khớp tối thiểu (mặc định 1). */
  min?: number;
}

export const LEGACY_RULES: Rule[] = [
  { name: 'danh sách (≥ 2 dòng "* ", "+ ", "- ")', re: /^[*+-] /gm, min: 2 },
  { name: 'dòng bắt đầu bằng > + -', re: /^[\t ]*[>+-]/m },
  { name: 'dấu `', re: /`/ },
  { name: 'công thức $...$', re: /\$([^ \t\n$]([^$]*[^ \t\n$])?)\$/ },
  { name: 'đậm __x__ hoặc **x**', re: /__([\s\S]+?)__(?!_)|\*\*([\s\S]+?)\*\*(?!\*)/ },
  { name: 'tiêu đề ## hoặc gạch dưới -----', re: /(^\s{0,3}#{2,6}[^#])|(^\s*[-=]{5,}\s*$)/m },
  { name: 'liên kết ](  ][', re: /\]\(|\]\[/ },
];

export const STRICT_RULES: Rule[] = [
  { name: 'danh sách (≥ 2 dòng)', re: /^[\t ]*(?:[*+-]|\d{1,3}[.)])[\t ]+\S/gm, min: 2 },
  { name: 'trích dẫn "> "', re: /^[\t ]*>[\t ]+\S/m },
  { name: 'code `x` hoặc ```', re: /`[^`\n]+`|^```/m },
  { name: 'đậm **x**', re: /\*\*\S(?:[^*\n]*\S)?\*\*/ },
  { name: 'tiêu đề ## ', re: /^\s{0,3}#{2,6}[\t ]+\S/m },
  { name: 'liên kết [chữ](url)', re: /\[[^\]\n]+\]\((?:https?:\/\/|\/)[^)\s]+\)/ },
];

export const MAX_SCAN = 1000;

export interface Detection {
  probable: boolean;
  rule?: string;
  match?: string;
  scanned: number;
}

export function detectMarkdown(text: string, rules: Rule[] = LEGACY_RULES): Detection {
  const s = text.length > MAX_SCAN ? text.slice(0, MAX_SCAN) : text;
  for (const r of rules) {
    if ((r.min ?? 1) > 1) {
      const all = s.match(r.re.global ? r.re : new RegExp(r.re.source, r.re.flags + 'g'));
      if (all && all.length >= (r.min ?? 1)) return { probable: true, rule: r.name, match: all.slice(0, 2).join(' | '), scanned: s.length };
    } else {
      const m = s.match(r.re.global ? new RegExp(r.re.source, r.re.flags.replace('g', '')) : r.re);
      if (m) return { probable: true, rule: r.name, match: m[0], scanned: s.length };
    }
  }
  return { probable: false, scanned: s.length };
}

export const probablyMarkdown = (text: string) => detectMarkdown(text).probable;
