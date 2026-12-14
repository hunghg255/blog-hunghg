---
title: 'Học từ Facebook #160: Menu "nhảy tới vùng" bằng Alt + /, dựng từ landmark ARIA của chính trang'
description: 'Trên Facebook bản web cũ, nhấn Alt + / sẽ hiện một thanh menu ở đầu trang liệt kê các vùng của trang (phần chính, điều hướng, tìm kiếm, cột bên) để người dùng bàn phím và trình đọc màn hình nhảy thẳng tới. Danh sách không viết tay: nó được dựng lại mỗi lần mở từ các thuộc tính role trong DOM, với tên lấy theo aria-labelledby có chống vòng lặp. Bài này đọc NavigationAssistantController, chỉ ra ba chỗ lệch (mũi tên trái phải đếm nhầm mảng, gõ chữ dùng keyCode, bỏ sót thẻ HTML có vai trò ngầm), và viết lại.'
date: '2026-12-14T03:20'
series: facebook
seriesOrder: 160
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-landmark-nav-menu.png
tags: ['facebook', 'accessibility', 'aria', 'keyboard', 'landmark']
---

Một người dùng chuột nhìn trang là biết đâu là bảng tin, đâu là cột bên, đâu là ô tìm kiếm. Người dùng bàn phím phải nhấn Tab qua hàng chục liên kết ở thanh trên cùng mới tới được nội dung. Người dùng trình đọc màn hình có phím tắt nhảy theo landmark, nhưng chỉ khi trang đánh dấu landmark đúng, và chỉ khi họ biết phím tắt của trình đọc mình dùng.

Facebook (bản web trước khi chuyển sang giao diện mới) giải bằng một thanh menu ẩn ở đầu trang: nhấn Alt + / thì nó hiện ra, liệt kê các vùng của trang hiện tại, chọn một mục là focus nhảy tới vùng đó. Module làm việc này là `NavigationAssistantController`. Điểm hay là danh sách không viết tay cho từng trang: nó được dựng từ chính các thuộc tính `role` trong DOM, nên trang nào đánh dấu landmark đúng là tự có menu đúng.

> [!TIP]
> **Tóm tắt**
> - **Danh sách từ DOM**: quét các phần tử có `role` là landmark (`main`, `banner`, `search`, `navigation`, `region`, `complementary`, `form`, `contentinfo`), đưa `main` lên đầu, bỏ phần tử ẩn hoặc không có kích thước.
> - **Tên theo ARIA**: `aria-labelledby` (đi đệ quy, nhớ id đã đi để không lặp vô hạn), rồi `aria-label`, rồi chữ bên trong (tối đa 100 ký tự). Ở tầng ngoài cùng không lấy chữ bên trong, vì chữ của cả vùng là vô nghĩa.
> - **Focus vào đúng chỗ**: với vùng tìm kiếm, biểu mẫu và region, nếu có phần tử được đánh dấu thì focus vào ô nhập bên trong thay vì cả vùng.
> - **Đúng một main**: khung nội dung tự gắn hoặc gỡ `role="main"` để trang luôn có đúng một vùng chính.
> - **Bàn phím**: roving tabindex, mũi tên trái phải xoay vòng, gõ chữ để nhảy (gom các phím cách nhau dưới 500 ms), Esc đóng và trả focus về chỗ cũ.
> - **Chỗ lệch**: mũi tên xoay vòng theo số menu nhưng đi trên mảng mục; gõ chữ dùng `String.fromCharCode(keyCode)` nên phím không phải chữ làm bẩn tiền tố; chỉ quét thuộc tính `role` nên bỏ sót `<main>`, `<nav>`, `<aside>`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/landmark-menu" title="Demo landmark-menu" loading="lazy" style="height: 1000px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/landmark-menu" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/landmarkMenu.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/landmarkMenu.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có một trang mẫu với thanh trên cùng, điều hướng, ô tìm kiếm, nội dung chính, cột bên và chân trang, một số dùng thẻ HTML (`<nav>`, `<aside>`), một số dùng thuộc tính `role`. Bấm vào ô tìm kiếm rồi nhấn Alt + / (hoặc nút "Mở menu vùng"). Trong menu, dùng mũi tên lên xuống, gõ chữ cái đầu để nhảy, Enter để tới vùng, Esc để quay lại đúng ô vừa bấm. Bật "Chỉ quét thuộc tính role (như Facebook)" để thấy vùng dùng thẻ HTML biến mất khỏi menu. Tắt "Hiện cột bên" rồi mở lại menu: danh sách dựng lại và không còn mục đó.

## Facebook làm thế nào?

### Mở và đóng

Phím tắt chỉ được gắn khi một cờ tính năng bật. Bộ nghe `keydown` trên `document` bắt Alt cùng phím `/`:

- Nếu menu đang mở: đóng các menu con, trả focus và ẩn thanh.
- Nếu đang đóng: nhớ phần tử đang có focus (`_hotKeyTrigger`), bỏ qua nếu phần tử đó nằm trong hộp thoại (`role="dialog"`, vì hộp thoại có thứ tự focus riêng), rồi hiện thanh và focus vào mục đầu tiên.

Một bộ nghe `keypress` ghi lại mã ký tự sinh ra ngay sau Alt + /. Mình đoán đây là để biết những bố cục bàn phím nơi Alt + / gõ ra một ký tự (và phím tắt đụng với việc gõ chữ), nhưng mã không có chú thích.

Khi hiện, thanh đẩy một tầng mới vào `KeyboardShortcuts` (để các phím tắt khác của trang không bắt phím trong lúc menu mở; cơ chế tầng phím tắt ở [#134](/blogs/facebook-keyboard-shortcut-layers)), và sau 50 ms phát một sự kiện `scroll` giả để các thành phần dính (sticky) tính lại vị trí, vì thanh làm trang dịch xuống. Khi ẩn, nó gỡ tầng, đặt mục đang chọn về 0, và phát `scroll` sau 350 ms (đợi hoạt ảnh thu lại).

Đóng có ba đường: Esc (ẩn và trả focus), Tab (ẩn ở lượt sự kiện kế tiếp bằng `setImmediate`, để focus đi tiếp tự nhiên ra khỏi thanh), hoặc chọn một mục.

Trả focus: nếu có `_hotKeyTrigger` thì focus về đó. Nếu không (mở bằng cách khác), focus vào phần tử tab tới được đầu tiên sau thanh.

### Dựng danh sách vùng

Mỗi lần hiện, và mỗi lần chuyển trang trong ứng dụng một trang (`PageTransitions`), menu "Các vùng của trang" được dựng lại:

1. `_validateMainSection` nhìn khung `#content`: nếu bên trong đã có `role="main"` mà chính khung cũng có thì đặt `role` của khung thành rỗng; nếu cả hai đều không có thì gắn `role="main"` cho khung. Mục tiêu là trang luôn có đúng một vùng chính.
2. Lấy mọi phần tử có thuộc tính `role`, giữ những cái có vai trò landmark, đưa `main` lên đầu, còn lại theo thứ tự trong tài liệu.
3. Với mỗi vùng: bỏ nếu không thấy được hoặc không có kích thước; tính tên; ghép với tiêu đề theo vai trò (đã dịch bằng `fbt`, ví dụ "Điều hướng {tên}"). Vai trò `region` dùng thẳng tên và bị bỏ nếu không có tên; `complementary` không tên thì gọi là "Thông tin bổ sung".
4. Với `search`, `region`, `form`: tìm phần tử con có lớp đánh dấu (`navigationFocus`). Nếu có, focus vào nó (hoặc phần tử tab tới được đầu tiên trong nó) thay vì cả vùng. Chọn "Tìm kiếm" là con trỏ nằm ngay trong ô nhập, không phải nhấn Tab thêm.
5. Khi một mục trong menu có focus, vùng tương ứng được tô viền để người dùng nhìn thấy mình sắp nhảy tới đâu.

### Tính tên của vùng

```js
_computeElementLabel(el, top, visited = []) {
  const id = el.getAttribute('id');
  const seen = visited.includes(id);
  if (!seen && id) visited.push(id);
  const ref = el.getAttribute('aria-labelledby');
  if (!seen && ref) return ref.split(' ').map(lookupAndRecurse).join('');
  return el.getAttribute('aria-label') || (top ? '' : el.innerText.substring(0, 100));
}
```

(đoạn trên rút gọn từ mã gốc). Đây là một phần nhỏ của thuật toán "Accessible Name Computation" trong chuẩn: đi theo `aria-labelledby`, nhớ id đã đi để không lặp vô hạn khi A trỏ tới B và B trỏ lại A, rồi tới `aria-label`, rồi chữ bên trong. Cờ `top` chặn bước cuối ở tầng ngoài cùng: tên của vùng `main` không nên là 100 ký tự đầu của bảng tin.

### Bàn phím trong thanh menu

Thanh dùng roving tabindex: chỉ mục đang chọn có `tabindex="0"`, các mục khác `-1`, nên Tab vào thanh dừng đúng một lần. Mũi tên trái phải (đã đổi chiều cho chữ phải sang trái qua `RTLKeys`) chuyển mục và xoay vòng ở hai đầu.

Gõ chữ để nhảy: mỗi phím được đổi thành ký tự bằng `String.fromCharCode(keyCode)`, nối vào `_keysSoFar`. Một bộ hẹn giờ 500 ms xoá chuỗi khi người dùng ngừng gõ. Việc tìm bắt đầu ở mục sau mục đang chọn lúc bắt đầu gõ, tới cuối, rồi vòng lại từ đầu, so tiền tố không phân biệt hoa thường.

## Bên trong: ba chỗ lệch

**Mũi tên đếm nhầm mảng.** Đoạn xử lý mũi tên lấy số lượng từ `_menubarMenus.length` (số menu thả xuống), nhưng chỉ số lại dùng để đặt `_menubarMenuItems[i]` (các mục trên thanh). Nếu thanh có mục không phải menu (một nút đơn), mũi tên phải ở mục cuối sẽ không vòng về đầu mà đi tới một chỉ số mà hàm đặt mục từ chối vì vượt mảng, và focus đứng yên. Bản viết lại tách thành `nextIndex(current, count, key)` nhận đúng số mục.

**Gõ chữ dùng `keyCode`.** `String.fromCharCode(keyCode)` chỉ đúng với chữ cái và số trên bàn phím Mỹ. Phím Shift (mã 16) ra một ký tự điều khiển, phím `/` (mã 191) ra `¿`, chữ có dấu tiếng Việt gõ bằng bộ gõ thì `keyCode` là 229. Các ký tự đó vẫn được nối vào tiền tố, nên sau khi lỡ nhấn Shift, gõ "Đ" sẽ không bao giờ khớp mục "Điều hướng" cho tới khi bộ hẹn giờ xoá chuỗi. Bản viết lại dùng `event.key`, bỏ mọi phím không phải một ký tự in được.

**Bỏ sót thẻ có vai trò ngầm.** Bộ quét chỉ lấy phần tử có thuộc tính `role`. Theo chuẩn, `<main>`, `<nav>`, `<aside>`, `<search>` là landmark sẵn; `<header>` và `<footer>` là `banner` và `contentinfo` khi không nằm trong `article`, `aside`, `main`, `nav`, `section`; `<section>` và `<form>` là `region` và `form` khi có tên. Trên Facebook thời đó, mọi landmark đều được gắn `role` tường minh nên không lộ ra; với trang dùng HTML ngữ nghĩa, menu sẽ trống. Bản viết lại hiểu cả vai trò ngầm và có cờ để tắt.

Một chỗ nhỏ nữa: khi `aria-labelledby` trỏ tới nhiều id, các tên con được nối không có khoảng trắng ("ĐiềuHướng" thay cho "Điều Hướng"). Chuẩn nối bằng một khoảng trắng.

## Viết lại

::: spoiler `src/lib/landmarkMenu.ts`: quét landmark, tính tên, chọn đích focus, xoay vòng và gõ chữ để nhảy

```ts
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
```

:::

## Đi qua code

- **`LANDMARK_ROLES`** là danh sách vai trò như bản gốc.
- **`roleOf(el, implicit)`** trả vai trò landmark của phần tử: thuộc tính `role` trước, rồi vai trò ngầm của thẻ nếu `implicit`. Quy tắc cho `header`/`footer` và `section`/`form` theo HTML-AAM.
- **`collectLandmarks(root, implicit)`** quét và đưa `main` lên đầu.
- **`computeLabel(el, top, doc, visited)`** như bản gốc, nối các tên con bằng khoảng trắng và bỏ khoảng trắng thừa.
- **`TITLES`** là tiêu đề theo vai trò; `region` trả thẳng tên (rỗng thì bị bỏ).
- **`buildSectionItems(landmarks, deps)`** dựng mục menu. Các phụ thuộc DOM (`isVisible`, `firstTabbable`, `isTabbable`) được truyền vào để test được bằng DOM giả.
- **`ensureSingleMain(content)`** như `_validateMainSection`, nhưng gỡ hẳn thuộc tính thay vì đặt rỗng, và đếm cả thẻ `<main>`.
- **`nextIndex`** xoay vòng trên đúng số mục.
- **`createTypeahead(getLabels, delay, now)`** trả `press(key, activeIndex)` → chỉ số cần focus. `now` truyền vào để test không phụ thuộc đồng hồ.

## Tại sao không làm cách khác?

- **Một liên kết "Bỏ qua tới nội dung chính".** Nên có, và rẻ. Nhưng nó chỉ đưa tới một chỗ; menu vùng đưa tới mọi vùng, kể cả ô tìm kiếm và cột bên.
- **Danh sách viết tay cho từng trang.** Dễ lệch với trang thật: thêm một cột bên mà quên cập nhật danh sách. Dựng từ DOM thì menu luôn khớp trang, và còn là lý do để các nhóm đánh dấu landmark đúng.
- **Dựa hoàn toàn vào phím tắt của trình đọc màn hình.** Người dùng bàn phím không dùng trình đọc (người bị run tay, người quen bàn phím) không có những phím đó. Mỗi trình đọc lại có phím khác nhau.
- **Dựng danh sách một lần khi tải trang.** Ứng dụng một trang đổi nội dung mà không tải lại. Dựng lại mỗi lần mở là rẻ (vài chục phần tử) và luôn đúng.

## Edge case và cạm bẫy

- **Phím tắt đụng với bộ gõ.** Alt + / trên một số bố cục bàn phím gõ ra ký tự. Cho phép đổi phím tắt, hoặc bỏ qua khi focus đang ở ô nhập có bộ gõ đang soạn (`event.isComposing`).
- **Hộp thoại đang mở.** Mở menu khi có hộp thoại sẽ kéo focus ra khỏi hộp thoại, phá vòng focus của nó. Kiểm tra như Facebook, hoặc đơn giản là không mở khi trang có `<dialog open>` hay `aria-modal`.
- **Trả focus về phần tử đã bị gỡ.** Phần tử nhớ lúc mở có thể đã biến mất khi đóng (chuyển trang). Kiểm tra `isConnected` trước khi focus, nếu không thì lùi về phần tử đầu tiên sau thanh.
- **Focus vào vùng không có tabindex.** `main.focus()` không làm gì nếu `main` không có `tabindex`. Đặt `tabindex="-1"` tạm thời trước khi focus.
- **Tên vùng trùng nhau.** Hai `navigation` không tên đều thành "Điều hướng". Đặt `aria-label` cho từng cái ("Điều hướng chính", "Điều hướng trang cá nhân").

## Dùng trong dự án

```ts
import { buildSectionItems, collectLandmarks, createTypeahead } from './landmarkMenu';

const tabbable = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

function openRegionMenu() {
  const items = buildSectionItems(collectLandmarks(document), {
    doc: document,
    isVisible: (el) => (el as HTMLElement).offsetParent !== null,
    isTabbable: (el) => el.matches(tabbable),
    firstTabbable: (el) => el.querySelector(tabbable),
  });
  renderMenu(items, {
    onSelect(item) {
      const el = item.focusTarget as HTMLElement;
      if (!el.matches(tabbable)) el.setAttribute('tabindex', '-1');
      el.focus();
    },
  });
}

const typeahead = createTypeahead(() => currentItems.map((i) => i.label));
menuEl.addEventListener('keydown', (e) => {
  const hit = typeahead.press(e.key, activeIndex);
  if (hit >= 0) focusItem(hit);
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { collectLandmarks, computeLabel, createTypeahead, nextIndex } from './landmarkMenu';

test('main lên đầu và hiểu thẻ ngầm', () => {
  document.body.innerHTML = '<nav></nav><div role="search"></div><main></main>';
  expect(collectLandmarks(document).map((e) => e.tagName)).toEqual(['MAIN', 'NAV', 'DIV']);
  expect(collectLandmarks(document, false).map((e) => e.tagName)).toEqual(['DIV']);
});

test('aria-labelledby vòng lặp không treo', () => {
  document.body.innerHTML = '<nav id="a" aria-labelledby="b"></nav><span id="b" aria-labelledby="a">x</span>';
  expect(() => computeLabel(document.getElementById('a')!, true, document)).not.toThrow();
});

test('mũi tên xoay vòng theo số mục', () => {
  expect(nextIndex(2, 3, 'right')).toBe(0);
  expect(nextIndex(0, 3, 'left')).toBe(2);
});

test('gõ liền thành tiền tố, Shift không làm bẩn', () => {
  let t = 0;
  const ta = createTypeahead(() => ['Chính', 'Tìm kiếm', 'Thông tin bổ sung'], 500, () => t);
  expect(ta.press('t', 0)).toBe(1);
  t += 100;
  ta.press('Shift', 1);
  expect(ta.press('h', 0)).toBe(2);
});
```

:::

## So với thư viện và chuẩn web

- **WAI-ARIA Landmarks** và **HTML-AAM** định nghĩa các vai trò và vai trò ngầm của thẻ; **Accessible Name and Description Computation** là thuật toán đầy đủ mà `computeLabel` làm một phần.
- **ARIA Authoring Practices**: mẫu "Menubar" (roving tabindex, mũi tên, gõ chữ để nhảy) là nguồn của cách bàn phím ở đây.
- **Trình đọc màn hình** có phím nhảy theo landmark (NVDA và JAWS dùng `D`, VoiceOver dùng rotor), nhưng chỉ cho người dùng trình đọc.
- **Tiện ích "Landmark Navigation via Keyboard"** cho trình duyệt làm đúng việc của menu này ở mọi trang.
- **`dom-accessibility-api`** (dùng bởi Testing Library) cài thuật toán tính tên đầy đủ, nên dùng khi cần tên chính xác.
- Trong series: [#134](/blogs/facebook-keyboard-shortcut-layers) (tầng phím tắt), [#54](/blogs/facebook-focus-table-grid) (lưới focus bằng mũi tên trong bảng).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- **#160 Menu nhảy tới vùng dựng từ landmark ARIA** (bài này)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




