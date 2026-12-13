/**
 * "Lan, Minh và Hoa", "1 giờ và 5 phút", "1:05:09": ghép danh sách và
 * thời lượng theo ngôn ngữ, mỗi mẩu là một chuỗi dịch riêng.
 *
 * Viết lại từ ý tưởng của intlList và DurationFormatter trong code Facebook.
 * Bản gốc dùng fbt (mỗi mẫu như "{list of items} và {last item}" là một
 * chuỗi được dịch); ở đây thay bằng bảng mẫu nhỏ cho vi và en.
 */

export type Conjunction = 'and' | 'or' | 'none';
export type Delimiter = 'comma' | 'semicolon';

export interface ListMessages {
  /** Ghép phần đầu với một mục ở giữa. */
  middle: Record<Delimiter, string>;
  /** Ghép phần đầu với mục cuối. */
  last: Record<Conjunction, string> & { noneSemicolon: string };
}

/** Mẫu có {a} và {b}. Bản gốc cũng là mẫu hai chỗ trống, dịch được từng cái. */
export const LIST_MESSAGES: Record<'vi' | 'en', ListMessages> = {
  vi: {
    middle: { comma: '{a}, {b}', semicolon: '{a}; {b}' },
    last: { and: '{a} và {b}', or: '{a} hoặc {b}', none: '{a}, {b}', noneSemicolon: '{a}; {b}' },
  },
  en: {
    middle: { comma: '{a}, {b}', semicolon: '{a}; {b}' },
    last: { and: '{a} and {b}', or: '{a} or {b}', none: '{a}, {b}', noneSemicolon: '{a}; {b}' },
  },
};

/** Điền mẫu nhưng giữ nguyên kiểu của a và b (chuỗi, phần tử React...). */
function fill<T>(tpl: string, a: Array<T | string>, b: T | string): Array<T | string> {
  const out: Array<T | string> = [];
  for (const piece of tpl.split(/(\{a\}|\{b\})/)) {
    if (piece === '{a}') out.push(...a);
    else if (piece === '{b}') out.push(b);
    else if (piece) out.push(piece);
  }
  return out;
}

/**
 * Ghép danh sách thành mảng các mẩu. Mục có thể là phần tử React: hàm không
 * nối chuỗi, chỉ chèn chữ nối vào giữa.
 *
 * Cách ghép giống bản gốc: gập từ trái sang phải bằng mẫu "giữa", rồi ghép
 * mục cuối bằng mẫu "cuối". Vì vậy dịch giả quyết định cả dấu phẩy lẫn chữ
 * "và"; tiếng Anh muốn có dấu phẩy Oxford thì sửa mẫu, không sửa code.
 */
export function formatListParts<T>(items: readonly T[], opts: { conjunction?: Conjunction; delimiter?: Delimiter; locale?: 'vi' | 'en' } = {}): Array<T | string> {
  const msg = LIST_MESSAGES[opts.locale ?? 'vi'];
  const conj = opts.conjunction ?? 'and';
  const delim = opts.delimiter ?? 'comma';
  if (items.length === 0) return [];
  if (items.length === 1) return [items[0]];
  let acc: Array<T | string> = [items[0]];
  for (let i = 1; i < items.length - 1; i++) acc = fill(msg.middle[delim], acc, items[i]);
  const lastTpl = conj === 'none' && delim === 'semicolon' ? msg.last.noneSemicolon : msg.last[conj];
  return fill(lastTpl, acc, items[items.length - 1]);
}

export function formatList(items: readonly string[], opts?: Parameters<typeof formatListParts>[1]): string {
  return formatListParts(items, opts).join('');
}

/** Dùng API chuẩn khi có: Intl.ListFormat (không ghép được phần tử React). */
export function formatListIntl(items: readonly string[], locale: string, conjunction: Exclude<Conjunction, 'none'> = 'and'): string {
  return new Intl.ListFormat(locale, { type: conjunction === 'and' ? 'conjunction' : 'disjunction' }).format(items);
}

// ------------------------------------------------------------------ thời lượng

/**
 * "1:05:09" cho nhãn thời lượng video. Giờ chỉ hiện khi có; phút chỉ đệm 0
 * khi có giờ ("5:09" nhưng "1:05:09").
 *
 * Bản gốc lấy giây bằng `a % 60` mà không làm tròn, nên số giây lẻ đi thẳng
 * vào chuỗi: 65.5 thành "1:05.5", 125.04 thành "2:05.040000000000006". Số âm
 * thì Math.floor(-5 / 3600) = -1 và ra "-1:59:55". Ở đây làm tròn xuống và
 * đặt dấu trừ ở ngoài.
 */
export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) return '--:--';
  const sign = totalSeconds < 0 ? '-' : '';
  let s = Math.floor(Math.abs(totalSeconds));
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const mm = h && m < 10 ? '0' + m : String(m);
  const ss = s < 10 ? '0' + s : String(s);
  return sign + (h ? `${h}:` : '') + `${mm}:${ss}`;
}

/** Bản đúng nguyên văn công thức gốc, để demo và test so sánh. */
export function legacyFormatShort(a: number): string {
  const b = Math.floor(a / 3600);
  a -= b * 3600;
  const c = Math.floor(a / 60);
  a -= c * 60;
  a = a % 60;
  let d = b ? b + ':' : '';
  d += !b || c >= 10 ? String(c) : '0' + c;
  d += ':';
  d += a >= 10 ? String(a) : '0' + a;
  return d;
}

type Unit = 'hour' | 'minute' | 'second';

const UNIT_WORDS: Record<'vi' | 'en', Record<Unit, { one: string; other: string }>> = {
  vi: { hour: { one: 'giờ', other: 'giờ' }, minute: { one: 'phút', other: 'phút' }, second: { one: 'giây', other: 'giây' } },
  en: { hour: { one: 'hour', other: 'hours' }, minute: { one: 'minute', other: 'minutes' }, second: { one: 'second', other: 'seconds' } },
};

function unit(n: number, u: Unit, locale: 'vi' | 'en'): string {
  // Tiếng Việt không có số nhiều; tiếng Anh có "one"/"other". Bản gốc để fbt
  // lo việc này bằng nhánh "_1" và "*" cho từng tham số.
  const form = new Intl.PluralRules(locale).select(n) === 'one' ? 'one' : 'other';
  return `${n} ${UNIT_WORDS[locale][u][form]}`;
}

const AND: Record<'vi' | 'en', string> = { vi: 'và', en: 'and' };

/**
 * Thời lượng bằng chữ, giữ tối đa hai đơn vị lớn nhất như bản gốc:
 * từ 1 giờ: "giờ và phút" (bỏ giây); từ 1 phút: "phút và giây"; dưới đó: "giây".
 * Đơn vị bằng 0 thì bỏ: 3600 là "1 giờ", không phải "1 giờ và 0 phút".
 */
export function formatDurationWords(totalSeconds: number, locale: 'vi' | 'en' = 'vi', opts: { minuteGranularity?: boolean } = {}): string {
  const t = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const pair = (a: string, b?: string) => (b ? `${a} ${AND[locale]} ${b}` : a);
  if (h > 0) return pair(unit(h, 'hour', locale), m ? unit(m, 'minute', locale) : undefined);
  if (opts.minuteGranularity) return unit(m, 'minute', locale);
  if (m > 0) return pair(unit(m, 'minute', locale), s ? unit(s, 'second', locale) : undefined);
  return unit(s, 'second', locale);
}
