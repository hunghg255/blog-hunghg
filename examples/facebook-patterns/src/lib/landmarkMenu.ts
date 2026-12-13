/**
 * Menu "nhảy tới vùng" cho người dùng bàn phím và trình đọc màn hình:
 * - quét các vùng landmark (main, navigation, search...), đưa main lên đầu;
 * - đặt tên mỗi vùng theo aria-labelledby, aria-label, chống vòng lặp tham chiếu;
 * - với vùng tìm kiếm/biểu mẫu, chọn phần tử nhận focus bên trong thay vì cả vùng;
 * - đảm bảo trang có đúng một main;
 * - thanh menu dùng roving tabindex, mũi tên trái phải xoay vòng, gõ chữ để nhảy tới mục.
 * Ý tưởng từ NavigationAssistantController của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export const LANDMARK_ROLES = ['main', 'banner', 'search', 'navigation', 'region', 'complementary', 'form', 'contentinfo'] as const;
export type LandmarkRole = (typeof LANDMARK_ROLES)[number];

/** Vai trò ngầm của thẻ HTML. Facebook chỉ quét thuộc tính role nên bỏ sót các thẻ này. */
const IMPLICIT: Record<string, LandmarkRole> = {
  MAIN: 'main',
  NAV: 'navigation',
  ASIDE: 'complementary',
  SEARCH: 'search',
};

export function roleOf(el: Element, implicit = true): LandmarkRole | null {
  const explicit = el.getAttribute('role');
  if (explicit) return (LANDMARK_ROLES as readonly string[]).includes(explicit) ? (explicit as LandmarkRole) : null;
  if (!implicit) return null;
  if (IMPLICIT[el.tagName]) return IMPLICIT[el.tagName];
  // header/footer chỉ là banner/contentinfo khi không nằm trong article, aside, main, nav, section.
  if (el.tagName === 'HEADER' || el.tagName === 'FOOTER') {
    if (el.parentElement?.closest('article, aside, main, nav, section')) return null;
    return el.tagName === 'HEADER' ? 'banner' : 'contentinfo';
  }
  // section và form chỉ là landmark khi có tên.
  if ((el.tagName === 'SECTION' || el.tagName === 'FORM') && (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby'))) {
    return el.tagName === 'SECTION' ? 'region' : 'form';
  }
  return null;
}

/** Lấy các vùng landmark theo thứ tự trong tài liệu, main đứng trước. */
export function collectLandmarks(root: ParentNode, implicit = true): Element[] {
  const main: Element[] = [];
  const rest: Element[] = [];
  const selector = implicit ? '[role], main, nav, aside, search, header, footer, section, form' : '[role]';
  root.querySelectorAll(selector).forEach((el) => {
    const role = roleOf(el, implicit);
    if (role === 'main') main.push(el);
    else if (role) rest.push(el);
  });
  return [...main, ...rest];
}

/**
 * Tên của một phần tử: aria-labelledby (đệ quy, mỗi id chỉ đi một lần), rồi aria-label,
 * rồi chữ bên trong (tối đa 100 ký tự). Ở tầng ngoài cùng (top) không lấy chữ bên trong,
 * vì chữ của cả vùng main thì dài và vô nghĩa.
 */
export function computeLabel(el: Element, top: boolean, doc: Pick<Document, 'getElementById'>, visited: string[] = []): string {
  const id = el.getAttribute('id');
  const seen = id !== null && visited.includes(id);
  if (!seen && id) visited.push(id);
  const labelledby = el.getAttribute('aria-labelledby');
  if (!seen && labelledby) {
    return labelledby
      .split(/\s+/)
      .filter(Boolean)
      .map((ref) => {
        const target = doc.getElementById(ref);
        return target ? computeLabel(target, false, doc, visited) : '';
      })
      .join(' ')
      .trim();
  }
  const aria = el.getAttribute('aria-label');
  if (aria) return aria;
  if (top) return '';
  const text = (el as HTMLElement).innerText ?? el.textContent ?? '';
  return text.trim().slice(0, 100);
}

const TITLES: Record<LandmarkRole, (name: string) => string> = {
  main: (n) => (n ? `Chính: ${n}` : 'Phần chính'),
  banner: (n) => (n ? `Biểu ngữ ${n}` : 'Biểu ngữ'),
  search: (n) => (n ? `Tìm kiếm ${n}` : 'Tìm kiếm'),
  navigation: (n) => (n ? `Điều hướng ${n}` : 'Điều hướng'),
  // region không tên thì bỏ qua: một vùng vô danh không giúp ai định hướng.
  region: (n) => n,
  complementary: (n) => n || 'Thông tin bổ sung',
  form: (n) => (n ? `Biểu mẫu ${n}` : 'Biểu mẫu'),
  contentinfo: (n) => (n ? `Chân trang ${n}` : 'Chân trang'),
};

export interface SectionItem {
  label: string;
  role: LandmarkRole;
  /** Vùng được tô sáng khi mục này đang focus trong menu. */
  section: Element;
  /** Phần tử nhận focus khi chọn mục. */
  focusTarget: Element;
}

export interface SectionDeps {
  doc: Pick<Document, 'getElementById'>;
  isVisible(el: Element): boolean;
  /** Phần tử tab tới được đầu tiên bên trong, hoặc null. */
  firstTabbable(el: Element): Element | null;
  isTabbable(el: Element): boolean;
  implicit?: boolean;
}

export function buildSectionItems(landmarks: Element[], deps: SectionDeps): SectionItem[] {
  const out: SectionItem[] = [];
  for (const section of landmarks) {
    if (!deps.isVisible(section)) continue;
    const role = roleOf(section, deps.implicit ?? true);
    if (!role) continue;
    const label = TITLES[role](computeLabel(section, true, deps.doc));
    if (!label) continue;
    let focusTarget: Element = section;
    if (role === 'search' || role === 'region' || role === 'form') {
      const marked = section.querySelector('.navigation-focus');
      if (marked) focusTarget = deps.isTabbable(marked) ? marked : (deps.firstTabbable(marked) ?? marked);
    }
    out.push({ label, role, section, focusTarget });
  }
  return out;
}

/**
 * Giữ đúng một main: nếu khung nội dung có role=main mà bên trong cũng có main thì bỏ role ở khung,
 * nếu cả hai đều không có thì gắn role=main cho khung.
 */
export function ensureSingleMain(content: Element) {
  const inner = content.querySelectorAll('[role="main"], main').length;
  const self = content.getAttribute('role') === 'main';
  if (inner && self) content.removeAttribute('role');
  else if (!inner && !self) content.setAttribute('role', 'main');
}

/** Mũi tên trái phải xoay vòng trên số mục thật của thanh menu (Facebook lấy nhầm số menu). */
export function nextIndex(current: number, count: number, key: 'left' | 'right'): number {
  if (count <= 0) return -1;
  return key === 'left' ? (current - 1 + count) % count : (current + 1) % count;
}

/**
 * Gõ chữ để nhảy tới mục: gom các ký tự gõ liền nhau (cách nhau dưới delay ms) thành một tiền tố,
 * tìm từ sau mục bắt đầu tới cuối, rồi vòng lại từ đầu. Không tìm thấy thì đứng yên.
 */
export function createTypeahead(getLabels: () => string[], delay = 500, now: () => number = () => Date.now()) {
  let typed = '';
  let lastAt = -Infinity;
  let from = 0;
  return {
    /** key là KeyboardEvent.key; phím không in được (Shift, mũi tên...) bị bỏ qua. */
    press(key: string, activeIndex: number): number {
      if (key.length !== 1 || key === ' ') return -1;
      const t = now();
      if (t - lastAt > delay) typed = '';
      lastAt = t;
      if (!typed) from = activeIndex;
      typed += key.toLowerCase();
      const labels = getLabels().map((l) => l.trim().toLowerCase());
      const match = (a: number, b: number) => {
        for (let i = a; i < b; i++) if (labels[i].startsWith(typed)) return i;
        return -1;
      };
      let hit = match(from + 1, labels.length);
      if (hit < 0) hit = match(0, from + 1);
      return hit < 0 ? from : hit;
    },
    get typed() {
      return typed;
    },
  };
}
