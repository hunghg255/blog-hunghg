/**
 * Cấu hình tooltip ghép từ nhiều nguồn: thuộc tính `data-tooltip-*` viết trong HTML, kho dữ liệu
 * gắn theo phần tử (đặt bằng JS), và giá trị mặc định. Đọc có kiểu, ưu tiên rõ ràng, và báo khi
 * hai nguồn nói khác nhau.
 *
 * Viết lại từ TooltipData của Facebook. Bản gốc:
 * - `delay = attr ? parseInt(attr, 10) || 1000 : 0`: không có thuộc tính thì 0 ms, ghi rõ "0" thì
 *   thành 1000 ms (0 là falsy), "abc" cũng 1000;
 * - `offsetY` lấy nguyên chuỗi từ thuộc tính, mặc định là số 0, nên `top + offsetY` có lúc là phép
 *   nối chuỗi;
 * - cập nhật bằng `next.x || prev.x`, nên đã bật `persistOnClick` hay `overflowDisplay` thì không tắt được;
 * - hai đường code sau một killswitch có thứ tự ưu tiên ngược nhau cho nội dung: một đường để
 *   kho thắng thuộc tính, đường kia để thuộc tính thắng kho.
 * `legacyRead` và `legacyUpdate` giữ đúng các hành vi đó.
 */

export const POSITIONS = ['above', 'below', 'left', 'right'] as const;
export const ALIGNS = ['left', 'center', 'right'] as const;
export type Position = (typeof POSITIONS)[number];
export type AlignH = (typeof ALIGNS)[number];

export interface TooltipConfig {
  content: string | null;
  delay: number;
  position: Position;
  alignH: AlignH;
  offsetY: number;
  suppress: boolean;
  overflowDisplay: boolean;
  persistOnClick: boolean;
}

export const DEFAULTS: TooltipConfig = {
  content: null,
  delay: 0,
  position: 'above',
  alignH: 'left',
  offsetY: 0,
  suppress: false,
  overflowDisplay: false,
  persistOnClick: false,
};

export type AttrReader = (name: string) => string | null;

export interface Problem {
  field: keyof TooltipConfig;
  message: string;
}

function parseIntStrict(raw: string): number | null {
  const s = raw.trim();
  return /^-?\d+$/.test(s) ? Number(s) : null;
}

/** Đọc thuộc tính có kiểu. Giá trị sai bị bỏ (rơi về nguồn sau) và được ghi vào `problems`. */
export function readAttributes(get: AttrReader, problems: Problem[] = []): Partial<TooltipConfig> {
  const out: Partial<TooltipConfig> = {};
  const content = get('data-tooltip-content');
  if (content != null && content !== '') out.content = content;

  const delay = get('data-tooltip-delay');
  if (delay != null) {
    const n = parseIntStrict(delay);
    if (n != null && n >= 0) out.delay = n;
    else problems.push({ field: 'delay', message: `data-tooltip-delay="${delay}" không phải số mili giây` });
  }
  const offset = get('data-tooltip-offsety');
  if (offset != null) {
    const n = parseIntStrict(offset);
    if (n != null) out.offsetY = n;
    else problems.push({ field: 'offsetY', message: `data-tooltip-offsety="${offset}" không phải số` });
  }
  const pos = get('data-tooltip-position');
  if (pos != null) {
    if ((POSITIONS as readonly string[]).includes(pos)) out.position = pos as Position;
    else problems.push({ field: 'position', message: `data-tooltip-position="${pos}" không thuộc ${POSITIONS.join(', ')}` });
  }
  const align = get('data-tooltip-alignh');
  if (align != null) {
    if ((ALIGNS as readonly string[]).includes(align)) out.alignH = align as AlignH;
    else problems.push({ field: 'alignH', message: `data-tooltip-alignh="${align}" không thuộc ${ALIGNS.join(', ')}` });
  }
  const display = get('data-tooltip-display');
  if (display != null) out.overflowDisplay = display === 'overflow';
  const persist = get('data-tooltip-persistonclick');
  if (persist != null) out.persistOnClick = persist !== 'false';
  return out;
}

export interface Resolved {
  config: TooltipConfig;
  /** Nguồn thắng cho từng trường. */
  source: Record<keyof TooltipConfig, 'default' | 'attribute' | 'store'>;
  conflicts: string[];
  problems: Problem[];
}

/**
 * Ghép theo một thứ tự duy nhất cho mọi trường: mặc định < thuộc tính < kho (JS đặt sau HTML).
 * Trường nào có ở cả hai nguồn mà giá trị khác nhau thì ghi vào `conflicts`.
 */
export function resolveTooltip(get: AttrReader, store: Partial<TooltipConfig> | undefined): Resolved {
  const problems: Problem[] = [];
  const attrs = readAttributes(get, problems);
  const config = { ...DEFAULTS };
  const source = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, 'default'])) as Resolved['source'];
  const conflicts: string[] = [];
  for (const key of Object.keys(DEFAULTS) as Array<keyof TooltipConfig>) {
    const a = attrs[key];
    const s = store?.[key];
    if (a !== undefined) {
      (config as Record<string, unknown>)[key] = a;
      source[key] = 'attribute';
    }
    if (s !== undefined) {
      if (a !== undefined && a !== s) conflicts.push(`${key}: thuộc tính ${JSON.stringify(a)}, kho ${JSON.stringify(s)}; dùng kho`);
      (config as Record<string, unknown>)[key] = s;
      source[key] = 'store';
    }
  }
  return { config, source, conflicts, problems };
}

/** Cập nhật kho: trường nào có trong `patch` (kể cả false, 0, "") thì ghi đè. */
export function updateStore(prev: Partial<TooltipConfig> | undefined, patch: Partial<TooltipConfig>): Partial<TooltipConfig> {
  const next: Partial<TooltipConfig> = { ...prev };
  for (const key of Object.keys(patch) as Array<keyof TooltipConfig>) {
    if (patch[key] !== undefined) (next as Record<string, unknown>)[key] = patch[key];
  }
  // Nội dung rỗng nghĩa là "không hiện", như bản gốc, nhưng nói rõ ra.
  if (patch.content === '') next.suppress = true;
  return next;
}

/** Kho gắn theo phần tử, không giữ phần tử sống khi nó bị gỡ khỏi trang. */
export class TooltipStore<K extends object = Element> {
  private map = new WeakMap<K, Partial<TooltipConfig>>();
  get(el: K) {
    return this.map.get(el);
  }
  set(el: K, patch: Partial<TooltipConfig>) {
    this.map.set(el, updateStore(this.map.get(el), patch));
  }
  remove(el: K) {
    this.map.delete(el);
  }
}

// ---------------------------------------------------------------------------
// Cách cũ (rút gọn, tên đặt lại).

export interface LegacyConfig {
  content: unknown;
  delay: number;
  position: string;
  alignH: string;
  offsetY: string | number;
  suppress: boolean;
  overflowDisplay: boolean;
  persistOnClick: string | boolean | null;
}

export function legacyDelay(raw: string | null): number {
  return raw ? parseInt(raw, 10) || 1e3 : 0;
}

/**
 * `separate = true` là đường code mới hơn (thuộc tính thắng kho cho nội dung), `false` là đường
 * sau killswitch (kho thắng mọi thứ, kể cả nội dung).
 */
export function legacyRead(get: AttrReader, store: Partial<LegacyConfig> | undefined, separate = true): LegacyConfig {
  const fromAttrs = {
    delay: legacyDelay(get('data-tooltip-delay')),
    position: get('data-tooltip-position') || 'above',
    alignH: get('data-tooltip-alignh') || 'left',
    offsetY: get('data-tooltip-offsety') || 0,
    suppress: false,
    overflowDisplay: get('data-tooltip-display') === 'overflow',
    persistOnClick: get('data-tooltip-persistonclick'),
  };
  if (!separate) return { content: get('data-tooltip-content'), ...fromAttrs, ...store } as LegacyConfig;
  const { content: storeContent, ...rest } = store ?? {};
  return { ...fromAttrs, content: get('data-tooltip-content') ?? storeContent ?? null, ...rest } as LegacyConfig;
}

export function legacyUpdate(current: LegacyConfig, patch: Partial<LegacyConfig>): Partial<LegacyConfig> {
  return {
    content: patch.content || current.content,
    position: patch.position || current.position,
    alignH: patch.alignH || current.alignH,
    suppress: patch.suppress !== undefined ? patch.suppress : current.suppress,
    overflowDisplay: patch.overflowDisplay || current.overflowDisplay,
    persistOnClick: patch.persistOnClick || current.persistOnClick,
  };
}

/** Cách lớp hiển thị dùng `offsetY`: cộng vào toạ độ trên. Với chuỗi, đây là phép nối. */
export function placeTop(anchorTop: number, offsetY: string | number): number | string {
  return (anchorTop as number) + (offsetY as number);
}
