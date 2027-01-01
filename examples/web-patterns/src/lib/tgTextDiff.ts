/**
 * Chữ đổi thì chỉ phần khác nhau chuyển động, phần giống trượt tới chỗ mới. Theo ý tưởng AnimatedTextView của
 * Telegram Android. Viết lại từ đầu.
 */
export interface TextPart {
  kind: 'same' | 'in' | 'out';
  text: string;
}

/** Cắt theo ký tự người đọc thấy, để không xẻ đôi emoji hay chữ có dấu. */
const split = (text: string, byWord: boolean) =>
  byWord ? (text.match(/\s+|[^\s]+/g) ?? []) : Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s) => s.segment);

export type Align = 'edges' | 'end';

/**
 * - `edges`: giữ đoạn đầu chung và đoạn cuối chung, thay phần giữa. Hợp với câu chữ.
 * - `end`: so từng vị trí tính từ bên phải. Hợp với số: hàng đơn vị so với hàng đơn vị.
 */
export function diffText(before: string, after: string, align: Align = 'edges', byWord = false): TextPart[] {
  const a = split(before, byWord);
  const b = split(after, byWord);
  const parts: TextPart[] = [];
  const push = (kind: TextPart['kind'], tokens: string[]) => {
    if (!tokens.length) return;
    const last = parts.at(-1);
    if (kind === 'same' && last?.kind === 'same') last.text += tokens.join('');
    else parts.push({ kind, text: tokens.join('') });
  };

  if (align === 'edges') {
    const shortest = Math.min(a.length, b.length);
    let head = 0;
    while (head < shortest && a[head] === b[head]) head++;
    let tail = 0;
    // không để đoạn cuối ăn lấn sang đoạn đầu: "aa" -> "aaa" chỉ thêm một chữ
    while (tail < shortest - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    push('same', b.slice(0, head));
    push('out', a.slice(head, a.length - tail));
    push('in', b.slice(head, b.length - tail));
    push('same', b.slice(b.length - tail));
    return parts;
  }

  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const old = a[i - (length - a.length)];
    const now = b[i - (length - b.length)];
    if (old === now) push('same', [now]);
    else {
      push('out', old === undefined ? [] : [old]);
      push('in', now === undefined ? [] : [now]);
    }
  }
  return parts;
}

export interface AnimateOptions {
  align?: Align;
  byWord?: boolean;
  /** chữ mới trồi từ dưới lên (số tăng) hay từ trên xuống (số giảm) */
  direction?: 1 | -1;
  duration?: number;
}

/** Thay chữ trong `host` có chuyển động. Chữ thật luôn nằm nguyên trong DOM, lớp chuyển động chỉ để nhìn. */
export function animateText(host: HTMLElement, after: string, { align, byWord, direction = 1, duration = 260 }: AnimateOptions = {}) {
  const before = host.dataset.text ?? host.textContent ?? '';
  if (before === after) return;
  host.querySelector('.tgtd-layer')?.remove(); // đang chạy dở thì bỏ, lấy chữ đích cũ làm điểm xuất phát
  host.dataset.text = after;
  host.textContent = after;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const layer = document.createElement('span');
  layer.className = 'tgtd-layer';
  layer.ariaHidden = 'true';
  layer.style.color = getComputedStyle(host).color; // lấy trước khi CSS cho chữ thật thành trong suốt
  host.append(layer);
  const timing = { duration, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)', fill: 'both' } as const;
  // đo bề rộng từng mảnh bằng chính lớp này, rồi suy ra vị trí trong dòng cũ và dòng mới
  const spans = diffText(before, after, align, byWord).map((part) => {
    const span = document.createElement('span');
    span.textContent = part.text;
    layer.append(span);
    return { part, span };
  });
  const widths = spans.map(({ span }) => span.getBoundingClientRect().width);
  let oldX = 0;
  let newX = 0;
  const animations = spans.map(({ part, span }, i) => {
    const from = oldX;
    const to = newX;
    if (part.kind !== 'in') oldX += widths[i];
    if (part.kind !== 'out') newX += widths[i];
    const shift = `${0.7 * direction}em`;
    if (part.kind === 'same') return span.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], timing);
    if (part.kind === 'in')
      return span.animate(
        [
          { transform: `translate(${to}px, ${shift})`, opacity: 0 },
          { transform: `translate(${to}px, 0)`, opacity: 1 },
        ],
        timing,
      );
    return span.animate(
      [
        { transform: `translate(${from}px, 0)`, opacity: 1 },
        { transform: `translate(${from}px, calc(-1 * ${shift}))`, opacity: 0 },
      ],
      timing,
    );
  });
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => layer.remove());
}
