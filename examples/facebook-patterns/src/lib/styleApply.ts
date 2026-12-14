/**
 * Viết lại ý tưởng của `StyleCore` (module `Style` của facebook.com, 67 module dùng nó):
 * - `apply(el, styles)`: đọc `el.style.cssText` thành một bảng thuộc tính → giá trị, xoá các thuộc tính
 *   con mà thuộc tính viết tắt mới sẽ ghi đè (đặt `margin` thì xoá `margin-left`...), gộp, rồi ghi lại
 *   `cssText` MỘT lần; giá trị rỗng thì thuộc tính bị bỏ khi ghi lại;
 * - kiểm tra lúc phát triển: số không có đơn vị cho thuộc tính cần đơn vị (`width: 10`) và chiều rộng,
 *   cao âm là lỗi;
 * - regex đọc `cssText` hiểu ngoặc đơn và chuỗi trong giá trị (`url(data:...;base64,...)`).
 * Bản gốc nhận ra thuộc tính con bằng TIỀN TỐ (`h.indexOf(prop + '-') === 0`): đặt `border` cũng xoá
 * `border-radius`, `border-collapse`; đặt `font` xoá cả `font-feature-settings`.
 * Bản gốc ghi lại bằng `a[c] && ...` nên giá trị số 0 (`opacity: 0`, `width: 0`) bị bỏ, kèm theo
 * thuộc tính cũ đã bị xoá: phần tử quay về giá trị của stylesheet.
 * Khác bản gốc: hàm thuần trên chuỗi `cssText`; thêm bảng thuộc tính con thật cho các viết tắt hay gặp;
 * kiểm tra trả về cảnh báo thay vì ném lỗi.
 */

/** Regex của bản gốc (giữ nguyên, kể cả `?:` lọt vào trong lớp ký tự). */
export const CSS_DECL_RE =
  /\s*([^\s:]+)\s*:\s*([^;('"]*(?:(?:\([^)]*\)|"[^"]*"|'[^']*')[^;(?:'"]*)*)(?:;|$)/g;

export type StyleMap = Record<string, string>;

export function parseCssText(css: string): StyleMap {
  const out: StyleMap = {};
  css.replace(CSS_DECL_RE, (_m, prop: string, value: string) => {
    out[prop] = value;
    return value;
  });
  return out;
}

/** Như bản gốc: bỏ thuộc tính có giá trị "falsy" (chuỗi rỗng, và cả số 0 nếu để nguyên kiểu số). */
export function serializeCss(map: Record<string, string | number>): string {
  let s = '';
  for (const k in map) if (map[k]) s += `${k}:${map[k]};`;
  return s;
}

export function hyphenate(prop: string): string {
  return prop.replace(/([A-Z])/g, '-$1').toLowerCase().replace(/^ms-/, '-ms-');
}

export interface ApplyResult {
  cssText: string;
  removed: string[];
}

/** Cách của bản gốc: xoá theo tiền tố `prop-`, giữ nguyên kiểu giá trị (nên số 0 bị bỏ khi ghi). */
export function applyLikeOriginal(cssText: string, styles: Record<string, string | number>): ApplyResult {
  return applyWith(cssText, styles, (existing, prop) => existing === prop || existing.startsWith(prop + '-'), false);
}

const SIDES = ['top', 'right', 'bottom', 'left'];
/** Thuộc tính viết tắt → các thuộc tính con nó đặt lại (rút gọn, đủ cho các trường hợp hay gặp). */
export const SHORTHANDS: Record<string, string[]> = {
  margin: SIDES.map((s) => `margin-${s}`),
  padding: SIDES.map((s) => `padding-${s}`),
  inset: SIDES,
  border: [
    ...SIDES.flatMap((s) => [`border-${s}`, `border-${s}-width`, `border-${s}-style`, `border-${s}-color`]),
    'border-width', 'border-style', 'border-color', 'border-image',
  ],
  'border-width': SIDES.map((s) => `border-${s}-width`),
  'border-color': SIDES.map((s) => `border-${s}-color`),
  'border-style': SIDES.map((s) => `border-${s}-style`),
  'border-radius': ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => `border-${c}-radius`),
  background: ['color', 'image', 'position', 'size', 'repeat', 'attachment', 'origin', 'clip'].map((p) => `background-${p}`),
  font: ['style', 'variant', 'weight', 'stretch', 'size', 'family'].map((p) => `font-${p}`).concat('line-height'),
  flex: ['flex-grow', 'flex-shrink', 'flex-basis'],
  overflow: ['overflow-x', 'overflow-y'],
  transition: ['property', 'duration', 'timing-function', 'delay'].map((p) => `transition-${p}`),
};

/** Bản viết lại: chỉ xoá đúng thuộc tính con theo bảng. */
export function applyStyles(cssText: string, styles: Record<string, string | number>): ApplyResult {
  return applyWith(cssText, styles, (existing, prop) => existing === prop || (SHORTHANDS[prop]?.includes(existing) ?? false), true);
}

function applyWith(
  cssText: string,
  styles: Record<string, string | number>,
  overrides: (existing: string, prop: string) => boolean,
  stringify: boolean,
): ApplyResult {
  const current: Record<string, string | number> = parseCssText(cssText);
  const removed: string[] = [];
  const next: Record<string, string | number> = {};
  for (const key of Object.keys(styles)) {
    const prop = hyphenate(key);
    for (const existing of Object.keys(current)) {
      if (overrides(existing, prop)) {
        if (existing !== prop) removed.push(existing);
        delete current[existing];
      }
    }
    next[prop] = stringify ? String(styles[key]) : styles[key];
  }
  return { cssText: serializeCss({ ...current, ...next }), removed };
}

const UNITLESS = new Set(['font-weight', 'line-height', 'opacity', 'z-index', 'animation-iteration-count', '-webkit-animation-iteration-count']);

/** Kiểm tra lúc phát triển, như invariant của bản gốc; trả về câu cảnh báo hoặc null. */
export function checkStyleValue(prop: string, value: string | number): string | null {
  const p = hyphenate(prop);
  if (UNITLESS.has(p)) return null;
  const v = String(value);
  if ((p === 'width' || p === 'height') && parseInt(v, 10) < 0) return `${p} không được âm: ${v}`;
  if (v !== '' && v !== '0' && !Number.isNaN(Number(v))) return `${p}: ${v} thiếu đơn vị, có phải ý là ${v}px?`;
  return null;
}
