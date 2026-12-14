/**
 * Textarea tự giãn theo nội dung, đo bằng một textarea "gương" ẩn.
 *
 * Viết lại từ ý tưởng của TextMetrics và TextAreaControl trong code Facebook.
 * Bản gốc tạo một textarea ẩn trong body, chép vài thuộc tính chữ sang, đặt
 * cùng chiều rộng nội dung, gán giá trị + "..." rồi đọc scrollHeight. Chiều
 * cao mới = max(chiều cao ban đầu, scrollHeight), cộng padding và viền nếu
 * box-sizing là border-box, chặn ở maxHeight.
 */

/** Các thuộc tính bản gốc chép sang gương (transferTextStyles). */
export const LEGACY_COPIED = ['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'lineHeight', 'wordWrap'] as const;

/**
 * Các thuộc tính thật sự ảnh hưởng tới chỗ xuống dòng. Thiếu một cái là gương
 * xuống dòng khác ô thật: letter-spacing làm chữ rộng ra, text-transform đổi
 * chữ thường thành hoa, tab-size đổi độ rộng tab, word-break đổi chỗ ngắt.
 */
export const COPIED = [
  ...LEGACY_COPIED,
  'fontVariant',
  'fontStretch',
  'letterSpacing',
  'wordSpacing',
  'textTransform',
  'textIndent',
  'tabSize',
  'whiteSpace',
  'wordBreak',
  'overflowWrap',
  'hyphens',
  'direction',
] as const;

export interface HeightInput {
  /** scrollHeight của gương (đã gồm padding nếu gương có padding). */
  contentHeight: number;
  /** Chiều cao nội dung lúc đầu (offsetHeight trừ padding và viền). */
  initialHeight: number;
  /** padding trên + dưới + viền trên + dưới. */
  boxOffset: number;
  borderBox: boolean;
  maxHeight?: number;
}

/**
 * Công thức của TextAreaControl.updateHeight, tách ra để test.
 * Trả về chiều cao đặt vào style và cờ đã chạm trần.
 */
export function computeHeight(i: HeightInput): { height: number; capped: boolean } {
  let h = Math.max(i.initialHeight, i.contentHeight);
  if (i.borderBox) h += i.boxOffset;
  if (i.maxHeight != null && h > i.maxHeight) return { height: i.maxHeight, capped: true };
  return { height: h, capped: false };
}

/**
 * Giá trị đưa vào gương. Bản gốc thêm "..." vào cuối:
 * - dòng cuối rỗng (văn bản kết thúc bằng xuống dòng) vẫn có chữ nên được tính
 *   là một dòng, con trỏ đứng ở dòng mới không bị cắt;
 * - ba dấu chấm làm dòng cuối dài thêm một chút, nên ô giãn trước khi chữ chạm
 *   mép, thay vì giãn trễ một nhịp.
 */
export function mirrorValue(value: string, suffix = '...'): string {
  return value + suffix;
}

export interface AutosizeOptions {
  minRows?: number;
  maxRows?: number;
  /** Ô trống thì đo theo placeholder (bản gốc có cờ này nhưng setter gõ sai tên). */
  growWithPlaceholder?: boolean;
  /** Chỉ chép 6 thuộc tính như bản gốc, để demo thấy gương lệch. */
  legacyStyles?: boolean;
  onResize?: (height: number, capped: boolean) => void;
}

/**
 * Gắn tự giãn vào một textarea. Trả về update() để gọi khi đổi giá trị bằng code,
 * và destroy().
 */
export function attachAutosize(ta: HTMLTextAreaElement, opts: AutosizeOptions = {}) {
  const doc = ta.ownerDocument;
  const mirror = doc.createElement('textarea');
  mirror.setAttribute('aria-hidden', 'true');
  mirror.tabIndex = -1;
  mirror.readOnly = true;
  // Gương nằm ngoài màn hình, không có padding/viền: chỉ đo phần chữ.
  mirror.style.cssText =
    'position:absolute;top:-9999px;left:-9999px;visibility:hidden;overflow:hidden;height:0;min-height:0;padding:0;border:0;box-sizing:content-box;resize:none;';
  doc.body.appendChild(mirror);

  const props = opts.legacyStyles ? LEGACY_COPIED : COPIED;
  let lastHeight = -1;

  function update() {
    const cs = getComputedStyle(ta);
    for (const p of props) (mirror.style as unknown as Record<string, string>)[p] = cs[p as keyof CSSStyleDeclaration] as string;
    const px = (v: string) => parseFloat(v) || 0;
    const padX = px(cs.paddingLeft) + px(cs.paddingRight);
    const boxOffset = px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth);
    const lineHeight = px(cs.lineHeight) || px(cs.fontSize) * 1.2;
    mirror.style.width = Math.max(ta.clientWidth - padX, 0) + 'px';
    const text = !ta.value && opts.growWithPlaceholder ? ta.placeholder : ta.value;
    mirror.value = mirrorValue(text);
    const contentHeight = mirror.scrollHeight;
    const minContent = (opts.minRows ?? 1) * lineHeight;
    const maxContent = opts.maxRows != null ? opts.maxRows * lineHeight : undefined;
    const borderBox = cs.boxSizing === 'border-box';
    const r = computeHeight({
      contentHeight,
      initialHeight: minContent,
      boxOffset,
      borderBox,
      maxHeight: maxContent != null ? maxContent + (borderBox ? boxOffset : 0) : undefined,
    });
    ta.style.overflowY = r.capped ? 'auto' : 'hidden';
    if (r.height !== lastHeight) {
      lastHeight = r.height;
      ta.style.height = r.height + 'px';
      opts.onResize?.(r.height, r.capped);
    }
  }

  const onInput = () => update();
  ta.addEventListener('input', onInput);
  update();

  return {
    update,
    destroy() {
      ta.removeEventListener('input', onInput);
      mirror.remove();
    },
  };
}

/** CSS mới: Chrome 123+ tự làm việc này bằng một dòng. */
export const supportsFieldSizing = (): boolean => typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content') === true;
