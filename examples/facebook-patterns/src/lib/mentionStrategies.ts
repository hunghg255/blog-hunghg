/**
 * Chuỗi chiến lược tìm "chữ đang gõ có phải mention không", viết lại từ
 * DocumentMentionsRegex, createCometAtSignComposerMentionStrategy,
 * createCometCapitalizedNameMentionStrategy và useCometMentionsStrategyResolver của Facebook.
 *
 * Mỗi chiến lược nhận chuỗi từ đầu ô soạn tới con trỏ và trả về đoạn cần tìm (hoặc null).
 * Bộ phân giải thử lần lượt từng chiến lược; cái đầu tiên khớp quyết định nguồn dữ liệu.
 */

/** Dấu câu không được nằm trong tên (giữ nguyên danh sách của bản gốc). */
export const PUNCTUATION = '\\.,\\+\\*\\?\\$\\@\\|#{}\\(\\)\\^\\-\\[\\]\\\\/!%\'"~=<>_:;';

/** Bản gốc: chữ đầu là A-Z ASCII, `\b` cũng chỉ hiểu chữ ASCII. */
export const NAME_ASCII = `\\b[A-Z][^\\s${PUNCTUATION}]`;
/** Bản sửa: chữ hoa bất kỳ (Đ, Á, Ö…) và không dựa vào `\b`. */
/** Cùng tập dấu câu, viết lại cho cờ `u` (cờ `u` không cho escape thừa như `\\@`). */
export const PUNCTUATION_U = '.,+*?$@|#{}()^\\-\\[\\]\\\\/!%\'"~=<>_:;';
export const NAME_UNICODE = `(?<![\\p{L}\\p{N}])\\p{Lu}[^\\s${PUNCTUATION_U}]`;

const AT = '@\\uff20'; // @ và ＠ toàn khổ

export interface MentionMatch {
  /** Chữ dùng để tìm (không gồm @). */
  matchingString: string;
  /** Đoạn sẽ bị thay bằng mention khi chọn (gồm cả @ nếu có). */
  replaceableString: string;
  /** Vị trí bắt đầu đoạn bị thay, tính từ đầu chuỗi. */
  leadOffset: number;
}

export interface MentionStrategy {
  name: string;
  find(text: string): MentionMatch | null;
}

/**
 * `@` rồi tới tên. Thử regex cho phép khoảng trắng (tối đa 75 cụm) trước,
 * không khớp thì thử regex không khoảng trắng (tối đa 50 ký tự).
 */
export function atSignStrategy(minMatchLength: number): MentionStrategy {
  const valid = `[^${AT}${PUNCTUATION}\\s]`;
  const joiner = `(?:\\.[ |$]| |[${PUNCTUATION}]|)`;
  const withSpaces = new RegExp(`(^|\\s|\\()([${AT}]((?:${valid}${joiner}){0,75}))$`);
  const noSpaces = new RegExp(`(^|\\s|\\()([${AT}]((?:${valid}){0,50}))$`);
  return {
    name: `AtSign(${minMatchLength})`,
    find(text) {
      const m = withSpaces.exec(text) ?? noSpaces.exec(text);
      if (!m) return null;
      const [, lead, replaceable, query] = m;
      if (query.length < minMatchLength) return null;
      return { matchingString: query, replaceableString: replaceable, leadOffset: m.index + lead.length };
    },
  };
}

/**
 * Không cần @: một chữ viết hoa ở cuối, đủ `minMatchLength` ký tự, không đứng sau `#`.
 * `unicode: false` là bản gốc (chỉ A-Z).
 */
export function capitalizedNameStrategy(minMatchLength: number, unicode = false): MentionStrategy {
  const re = unicode ? new RegExp(`(^|[^#])((?:${NAME_UNICODE}{1,})$)`, 'u') : new RegExp(`(^|[^#])((?:${NAME_ASCII}{1,})$)`);
  return {
    name: `CapitalizedName(${minMatchLength}${unicode ? ', unicode' : ''})`,
    find(text) {
      const m = re.exec(text);
      if (!m) return null;
      const [, lead, word] = m;
      if (word.length < minMatchLength) return null;
      return { matchingString: word, replaceableString: word, leadOffset: m.index + lead.length };
    },
  };
}

export interface StrategyEntry<S> {
  source: S;
  strategy: MentionStrategy;
}

export interface Resolved<S> {
  source: S | null;
  match: MentionMatch | null;
  strategy: string | null;
}

/**
 * Thử từng chiến lược theo thứ tự. Kết quả được nhớ theo chuỗi đầu vào.
 * `maxMemo` = Infinity giống bản gốc (Map không bao giờ xoá); số hữu hạn thì bỏ mục cũ nhất.
 */
export function createResolver<S>(entries: StrategyEntry<S>[], maxMemo = Infinity) {
  const memo = new Map<string, Resolved<S>>();
  const empty: Resolved<S> = { source: null, match: null, strategy: null };
  function resolve(text: string | null): Resolved<S> {
    if (text == null) return empty;
    const hit = memo.get(text);
    if (hit) return hit;
    let out = empty;
    for (const { source, strategy } of entries) {
      const match = strategy.find(text);
      if (match) {
        out = { source, match, strategy: strategy.name };
        break;
      }
    }
    memo.set(text, out);
    if (memo.size > maxMemo) memo.delete(memo.keys().next().value as string);
    return out;
  }
  return { resolve, memoSize: () => memo.size };
}

/** Thay đoạn mention trong chuỗi trước con trỏ bằng tên đã chọn. */
export function applyMention(beforeCaret: string, match: MentionMatch, name: string): string {
  return beforeCaret.slice(0, match.leadOffset) + name + ' ';
}

/** Cấu hình feed: @ (tìm mọi loại, từ 1 ký tự) rồi tên viết hoa (chỉ bạn bè, từ 3 ký tự). */
export function feedStrategies<S>(everyone: S, friendsOnly: S, unicode = false): StrategyEntry<S>[] {
  return [
    { source: everyone, strategy: atSignStrategy(1) },
    { source: friendsOnly, strategy: capitalizedNameStrategy(3, unicode) },
  ];
}

/** Cấu hình chat: chỉ @, gõ @ là hiện danh sách người trong cuộc trò chuyện. */
export function chatStrategies<S>(participants: S): StrategyEntry<S>[] {
  return [{ source: participants, strategy: atSignStrategy(0) }];
}

/** Lọc danh sách theo token: mọi token của truy vấn phải là tiền tố của một token trong tên. */
export function tokenMatch(name: string, query: string): boolean {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const nameTokens = fold(name).split(/\s+/);
  return fold(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((q) => nameTokens.some((t) => t.startsWith(q)));
}
