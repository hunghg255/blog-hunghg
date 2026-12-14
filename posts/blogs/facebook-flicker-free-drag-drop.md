---
title: 'Học từ Facebook #35: Kéo-thả sắp xếp và vùng thả file không nhấp nháy'
description: 'Hai mẹo kéo-thả của Facebook: chỉ đổi chỗ khi mép phần tử vượt mép đích, và đếm dragenter/dragleave để overlay thả file không chớp. Kèm hai bug bản gốc.'
date: '2026-10-27T16:30'
series: facebook
seriesOrder: 35
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-drag-drop.png
tags: ['facebook', 'drag-and-drop', 'react', 'ux', 'upload']
---

Kéo-thả bằng HTML5 Drag and Drop API trông đơn giản: `draggable`, vài sự kiện `dragstart`, `dragover`, `drop`. Làm thử thì gặp ngay hai kiểu "nhấp nháy" rất khó chịu:

1. **Danh sách sắp xếp lại giật qua giật lại.** Kéo một ảnh nhỏ qua một ảnh to: vừa chạm là đổi chỗ, đổi xong thì con trỏ lại nằm trên phần tử khác, đổi tiếp… danh sách rung như lên cơn.
2. **Overlay "Thả file vào đây" chớp tắt liên tục** khi rê file qua các nút, ô chữ bên trong vùng thả.

Trình đăng ảnh của Facebook (thư viện ảnh khi tạo bài) có lời giải gọn cho cả hai, trong hai hook `useCometDraggableItems` và `useFileDragEvents`. Đọc kỹ thì mỗi hook còn một bug nhỏ.

> [!TIP]
> **Tóm tắt**
> - Đổi chỗ chỉ khi **mép dẫn của phần tử đang kéo** (con trỏ cộng khoảng cách tới mép, nhớ lúc `dragstart`) vượt mép của phần tử đích, theo đúng hướng đang kéo.
> - Overlay thả file: dùng **bộ đếm** `dragenter`/`dragleave` thay cho cờ boolean, vì `dragleave` bắn mỗi khi con trỏ đi qua một phần tử con.
> - Bug bản gốc 1: thứ tự mới được lưu ở `dragend`, nên bấm Esc huỷ kéo vẫn đổi thứ tự.
> - Bug bản gốc 2: nhận diện "đang kéo file" bằng `dataTransfer.files != null`, nhưng `files` không bao giờ null, nên kéo một dòng chữ cũng bật overlay. Dùng `dataTransfer.types.includes('Files')`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/drag-drop" title="Demo drag-drop" loading="lazy" style="height: 860px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/drag-drop" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/dragReorder.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/dragReorder.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Thử kéo "Video ngắn" xuống qua "Album 12 ảnh" ở hai chế độ. Trong test tự động của mình, cùng một đường kéo cho 2 lần đổi chỗ với cách của Facebook và 14 lần với cách "đổi ngay khi chạm". Ở ô bên phải, cùng một lượt rê file qua 4 phần tử con làm overlay bật/tắt 2 lần với bộ đếm, 12 lần với cờ boolean.

## Facebook làm thế nào?

### Ngưỡng theo mép phần tử (`useCometDraggableItems`)

Module nằm trong `0 00MediaLibrary/media-upload/useCometDraggableItems.js` (có thêm một bản gần giống trong `DraggableList/`). Lúc bắt đầu kéo, hook đo khoảng cách từ con trỏ tới **bốn mép** của phần tử:

```js
onDragStart(event) {
  const target = event.currentTarget;
  event.dataTransfer?.setData('text/plain', target?.textContent ?? window.location.href);
  lastPointer.current = { x: event.pageX, y: event.pageY };
  const rect = target.getBoundingClientRect();
  edges.current = {
    top: event.clientY - rect.top,
    bottom: rect.bottom - event.clientY,
    left: event.clientX - rect.left,
    right: rect.right - event.clientX,
  };
  setDragIndex(Number(target.dataset.key));
}
```

Khi con trỏ đi qua phần tử khác, chỉ đổi chỗ nếu mép **đi đầu** của phần tử đang kéo đã vượt mép tương ứng của phần tử đích:

```js
onDragOver(event) {
  event.preventDefault();
  event.dataTransfer && (event.dataTransfer.dropEffect = 'move');
  const index = Number(event.currentTarget.dataset.key);
  if (isNaN(index) || index === targetIndex) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const delta = direction === 'vertical' ? event.pageY - lastPointer.current.y : event.pageX - lastPointer.current.x;
  const { top, bottom, left, right } = edges.current;
  if (direction === 'vertical') {
    if (delta < 0) event.clientY - top < rect.top && setTargetIndex(index);          // kéo lên: mép trên vượt mép trên
    else if (delta > 0) event.clientY + bottom > rect.bottom && setTargetIndex(index); // kéo xuống: mép dưới vượt mép dưới
  } else { /* tương tự với left/right */ }
  lastPointer.current = { x: event.pageX, y: event.pageY };
}
```

Hướng kéo lấy từ chênh lệch toạ độ giữa hai lần `dragover`. Không dùng điểm giữa, không dùng "con trỏ đã vào phần tử". Hệ quả: một ảnh cao 44px kéo qua một album cao 96px chỉ đổi chỗ khi **cả ảnh** đã trượt qua mép dưới của album. Lúc đó con trỏ đã nằm chắc trên vị trí mới, không có lần đổi ngược lại.

Danh sách hiển thị trong lúc kéo là một bản **xem trước** (`splice` ra khỏi vị trí cũ, chèn vào vị trí mới). Danh sách thật chỉ được cập nhật trong `onDragEnd`: nếu vị trí đích khác vị trí ban đầu thì `splice` trên mảng gốc rồi gọi `onReorder(next, from, to)`, sau đó đặt cả hai chỉ số về `-1`.

**Bug:** `dragend` bắn cho **mọi** cách kết thúc kéo: thả vào đúng chỗ, thả ra ngoài danh sách, hoặc bấm Esc. Code không phân biệt, nên huỷ kéo bằng Esc vẫn lưu thứ tự mới. Cách sửa: đánh dấu khi `drop` thật sự xảy ra, chỉ commit nếu có cờ đó (hoặc kiểm tra `event.dataTransfer.dropEffect === 'none'` trong `dragend`). Demo có công tắc "Commit cả khi huỷ (bản gốc)": cùng một lần kéo bị huỷ cho thứ tự `bcdaef` với bản gốc và giữ nguyên `abcdef` với bản sửa.

### Bộ đếm cho overlay thả file (`useFileDragEvents`)

Module trong `Drop UPload/useFileDragEvents.js`:

```js
function useFileDragEvents(onDrop, target = document.documentElement, filter) {
  const depth = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const handleEnter = (e) => {
    const files = e.dataTransfer?.files;
    if ((filter == null || filter(e)) && files != null) { e.preventDefault(); depth.current++; setIsDragging(true); }
  };
  const handleLeave = (e) => {
    const files = e.dataTransfer?.files;
    if (files != null && --depth.current === 0) setIsDragging(false);
  };
  const handleOver = (e) => { if (e.dataTransfer?.files != null) e.preventDefault(); };
  const handleDrop = (e) => { setIsDragging(false); /* gọi onDrop(files), depth.current = 0 */ };
  useEffect(() => {
    target.addEventListener('drop', handleDrop, true);
    target.addEventListener('dragenter', handleEnter, true);
    target.addEventListener('dragleave', handleLeave, true);
    target.addEventListener('dragover', handleOver, true);
    return () => { /* gỡ cả 4 */ };
  }, [...]);
  return isDragging;
}
```

Ba chi tiết đáng học: listener gắn ở **capture phase** trên cả trang (`document.documentElement`), `preventDefault()` trong `dragover` (thiếu dòng này thì trình duyệt không cho thả), và **bộ đếm** `depth`.

**Bug:** điều kiện `files != null` được đặt ra để chỉ phản ứng khi kéo file. Nhưng theo spec, `DataTransfer.files` luôn là một `FileList`, rỗng khi không kéo file, không bao giờ `null`. Kéo một dòng chữ, một link hay một ảnh có sẵn trong trang cũng làm bộ đếm tăng và bật overlay "Thả file vào đây". Trong demo, kéo "dòng chữ này" vào khung: bản gốc bật/tắt overlay 2 lần, bản sửa 0 lần. Ngoài ra trong lúc `dragenter`/`dragover`, trình duyệt **giấu nội dung file** (chỉ cho biết loại) để trang không đọc trộm được file người dùng mới kéo ngang qua. Cách đúng để biết đang kéo file là `dataTransfer.types.includes('Files')`.

```mermaid
sequenceDiagram
  participant U as Con trỏ
  participant Z as Vùng thả
  participant C as Ô con
  U->>Z: dragenter (depth = 1, hiện overlay)
  U->>C: dragenter (depth = 2)
  U->>Z: dragleave (depth = 1, vẫn hiện)
  Note over Z,C: Cờ boolean sẽ tắt overlay ở bước này: nhấp nháy
  U->>Z: dragenter (depth = 2)
  U->>C: dragleave (depth = 1)
  U->>Z: drop (depth = 0, ẩn, xử lý file)
```

## Bên trong trình duyệt: vì sao `dragleave` "nói dối"?

`dragenter` và `dragleave` hoạt động như `mouseover`/`mouseout`, không như `mouseenter`/`mouseleave`. Chúng bắn cho **từng phần tử** con trỏ đi vào/ra, và **nổi bọt** (bubble). Khi con trỏ đi từ vùng thả vào một nút bên trong:

1. `dragenter` bắn trên nút (nổi lên vùng thả).
2. `dragleave` bắn trên vùng thả, vì con trỏ vừa "rời" vùng thả để vào nút.

Thứ tự là **enter trước, leave sau**. Nếu dùng cờ boolean, bước 2 tắt overlay trong khi con trỏ vẫn đang ở trong vùng. Bộ đếm cân bằng mọi cặp enter/leave, chỉ về 0 khi con trỏ thật sự ra khỏi cả vùng.

Không có `dragenter`/`dragleave` phiên bản "không nổi bọt" như `mouseenter`. Hai cách khác thường gặp:

- So `event.relatedTarget` trong `dragleave`: bỏ qua nếu nó vẫn nằm trong vùng thả. Cách này phụ thuộc việc trình duyệt điền đúng `relatedTarget` cho sự kiện kéo; bộ đếm thì không cần chi tiết đó.
- Đặt `pointer-events: none` cho mọi phần tử con khi đang kéo. Hiệu quả, nhưng phải thêm class vào cả cây.

## Viết lại

Hook sắp xếp giữ nguyên ngưỡng theo mép, thêm cờ `dropped` để không commit khi huỷ:

```ts title=src/lib/dragReorder.ts
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (from < 0) return; // không phải phần tử của danh sách này
      event.preventDefault(); // cho phép thả
      event.dataTransfer.dropEffect = 'move';
      if (index === to) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const vertical = direction === 'vertical';
      const delta = vertical ? event.clientY - lastPointer.current.y : event.clientX - lastPointer.current.x;
      lastPointer.current = { x: event.clientX, y: event.clientY };
      if (swapRule === 'enter') {
        setTo(index);
        return;
      }
      const e = edges.current;
      if (vertical) {
        if (delta < 0 && event.clientY - e.top < rect.top) setTo(index);
        else if (delta > 0 && event.clientY + e.bottom > rect.bottom) setTo(index);
      } else {
        if (delta < 0 && event.clientX - e.left < rect.left) setTo(index);
        else if (delta > 0 && event.clientX + e.right > rect.right) setTo(index);
      }
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (from < 0) return;
      event.preventDefault();
      dropped.current = true;
    },
    onDragEnd: finish,
  });
```

`onDragEnd` gọi `finish()`: chỉ khi `dropped.current` là `true` (hoặc bật chế độ giống bản gốc) mới gọi `onReorder` với danh sách xem trước.

Hook vùng thả file dùng bộ đếm và nhận diện file qua `types`:

```ts title=src/lib/dragReorder.ts
    if (!el) return;
    const isFileDrag = (event: DragEvent | globalThis.DragEvent) => {
      const dt = event.dataTransfer;
      if (!dt) return false;
      return detect === 'types' ? Array.from(dt.types).includes('Files') : dt.files != null;
    };
    const show = (value: boolean) => {
      if (visible.current === value) return;
      visible.current = value;
      setActive(value);
      latest.current.onToggle?.(value);
    };
    const onEnter = (event: globalThis.DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      depth.current++;
      show(true);
    };
    const onLeave = (event: globalThis.DragEvent) => {
      if (!isFileDrag(event)) return;
      if (mode === 'boolean') show(false);
      else if (--depth.current <= 0) {
        depth.current = 0;
        show(false);
      }
    };
```

::: spoiler Xem toàn bộ src/lib/dragReorder.ts

```ts title=src/lib/dragReorder.ts
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';

/**
 * Sắp xếp lại danh sách bằng HTML5 drag-and-drop, không nhấp nháy
 * (ý tưởng từ useCometDraggableItems của Facebook).
 *
 * Mẹo chính: lúc bắt đầu kéo, nhớ khoảng cách từ con trỏ tới 4 mép của phần tử đang kéo.
 * Khi kéo lên, chỉ đổi chỗ khi MÉP TRÊN của phần tử đang kéo (con trỏ trừ khoảng cách đó)
 * đã vượt mép trên của phần tử đích; kéo xuống thì xét mép dưới. Nhờ vậy không đổi chỗ
 * qua lại liên tục khi hai phần tử cao khác nhau.
 *
 * Khác bản gốc: chỉ commit khi thật sự thả (drop). Bản gốc commit ở dragend, nên bấm Esc
 * hoặc thả ra ngoài vẫn đổi thứ tự.
 */

export type DragDirection = 'vertical' | 'horizontal';

export interface DragReorderOptions<T> {
  items: T[];
  getKey: (item: T) => string;
  onReorder: (next: T[], from: number, to: number) => void;
  direction?: DragDirection;
  /** 'edge' = cách của Facebook, 'enter' = đổi ngay khi con trỏ chạm phần tử khác */
  swapRule?: 'edge' | 'enter';
  /** true = commit cả khi huỷ (Esc, thả ra ngoài), giống bản gốc */
  commitOnCancel?: boolean;
  /** được gọi mỗi lần thứ tự xem trước thay đổi (để đếm "nhấp nháy") */
  onPreviewChange?: () => void;
}

interface Edges {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export function useDragReorder<T>({
  items,
  getKey,
  onReorder,
  direction = 'vertical',
  swapRule = 'edge',
  commitOnCancel = false,
  onPreviewChange,
}: DragReorderOptions<T>) {
  const [from, setFrom] = useState(-1);
  const [to, setTo] = useState(-1);
  const edges = useRef<Edges>({ top: 0, bottom: 0, left: 0, right: 0 });
  const lastPointer = useRef({ x: 0, y: 0 });
  const dropped = useRef(false);

  // danh sách xem trước: phần tử đang kéo đã nằm ở vị trí `to`
  const preview = useMemo(() => {
    const next = items.slice();
    if (from >= 0 && to >= 0 && from !== to) next.splice(to, 0, next.splice(from, 1)[0]);
    return next;
  }, [items, from, to]);

  const onPreviewChangeRef = useRef(onPreviewChange);
  onPreviewChangeRef.current = onPreviewChange;
  useEffect(() => {
    if (from >= 0) onPreviewChangeRef.current?.();
  }, [to, from]);

  const finish = useCallback(() => {
    if ((dropped.current || commitOnCancel) && from >= 0 && to >= 0 && from !== to) {
      onReorder(preview, from, to);
    }
    dropped.current = false;
    setFrom(-1);
    setTo(-1);
  }, [commitOnCancel, from, to, preview, onReorder]);

  const getItemProps = (index: number) => ({
    draggable: true,
    'data-index': index,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      edges.current = {
        top: event.clientY - rect.top,
        bottom: rect.bottom - event.clientY,
        left: event.clientX - rect.left,
        right: rect.right - event.clientX,
      };
      lastPointer.current = { x: event.clientX, y: event.clientY };
      event.dataTransfer.effectAllowed = 'move';
      // Firefox chỉ bắt đầu kéo khi có dữ liệu
      event.dataTransfer.setData('text/plain', getKey(items[index]));
      dropped.current = false;
      setFrom(index);
      setTo(index);
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (from < 0) return; // không phải phần tử của danh sách này
      event.preventDefault(); // cho phép thả
      event.dataTransfer.dropEffect = 'move';
      if (index === to) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const vertical = direction === 'vertical';
      const delta = vertical ? event.clientY - lastPointer.current.y : event.clientX - lastPointer.current.x;
      lastPointer.current = { x: event.clientX, y: event.clientY };
      if (swapRule === 'enter') {
        setTo(index);
        return;
      }
      const e = edges.current;
      if (vertical) {
        if (delta < 0 && event.clientY - e.top < rect.top) setTo(index);
        else if (delta > 0 && event.clientY + e.bottom > rect.bottom) setTo(index);
      } else {
        if (delta < 0 && event.clientX - e.left < rect.left) setTo(index);
        else if (delta > 0 && event.clientX + e.right > rect.right) setTo(index);
      }
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (from < 0) return;
      event.preventDefault();
      dropped.current = true;
    },
    onDragEnd: finish,
  });

  return { preview, draggingIndex: to, isDragging: from >= 0, getItemProps };
}

/**
 * Overlay "thả file vào đây" không nhấp nháy (ý tưởng từ useFileDragEvents).
 *
 * dragleave bắn mỗi khi con trỏ đi qua MỘT PHẦN TỬ CON, nên dùng bộ đếm enter/leave
 * thay vì một cờ boolean. Khác bản gốc:
 * - nhận diện kéo file bằng dataTransfer.types.includes('Files'). Bản gốc kiểm
 *   `dataTransfer.files != null`, mà `files` luôn là một FileList (có thể rỗng),
 *   nên kéo một dòng chữ hay một ảnh trong trang cũng hiện overlay;
 * - reset bộ đếm cả khi thả ở nơi khác hoặc khi kéo kết thúc ngoài cửa sổ.
 */
export interface FileDropOptions {
  onFiles: (files: File[]) => void;
  /** 'counter' (mặc định) hoặc 'boolean' (cách ngây thơ, để so sánh) */
  mode?: 'counter' | 'boolean';
  /** 'types' (mặc định) hoặc 'files-not-null' như bản gốc */
  detect?: 'types' | 'files-not-null';
  onToggle?: (visible: boolean) => void;
}

export function useFileDropZone<E extends HTMLElement>({ onFiles, mode = 'counter', detect = 'types', onToggle }: FileDropOptions) {
  const ref = useRef<E>(null);
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  const visible = useRef(false);
  const latest = useRef({ onFiles, onToggle });
  latest.current = { onFiles, onToggle };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const isFileDrag = (event: DragEvent | globalThis.DragEvent) => {
      const dt = event.dataTransfer;
      if (!dt) return false;
      return detect === 'types' ? Array.from(dt.types).includes('Files') : dt.files != null;
    };
    const show = (value: boolean) => {
      if (visible.current === value) return;
      visible.current = value;
      setActive(value);
      latest.current.onToggle?.(value);
    };
    const onEnter = (event: globalThis.DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      depth.current++;
      show(true);
    };
    const onLeave = (event: globalThis.DragEvent) => {
      if (!isFileDrag(event)) return;
      if (mode === 'boolean') show(false);
      else if (--depth.current <= 0) {
        depth.current = 0;
        show(false);
      }
    };
    const onOver = (event: globalThis.DragEvent) => {
      if (isFileDrag(event)) event.preventDefault();
    };
    const onDrop = (event: globalThis.DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      depth.current = 0;
      show(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length) latest.current.onFiles(files);
    };
    // kéo kết thúc ở chỗ khác (thả ngoài vùng, Esc): đưa bộ đếm về 0
    const reset = () => {
      depth.current = 0;
      show(false);
    };
    el.addEventListener('dragenter', onEnter);
    el.addEventListener('dragleave', onLeave);
    el.addEventListener('dragover', onOver);
    el.addEventListener('drop', onDrop);
    window.addEventListener('drop', reset);
    window.addEventListener('dragend', reset);
    return () => {
      el.removeEventListener('dragenter', onEnter);
      el.removeEventListener('dragleave', onLeave);
      el.removeEventListener('dragover', onOver);
      el.removeEventListener('drop', onDrop);
      window.removeEventListener('drop', reset);
      window.removeEventListener('dragend', reset);
    };
  }, [mode, detect]);

  return { ref, active };
}
```

:::

## Đi qua code

- **`setData('text/plain', …)` trong `dragstart`.** Firefox không bắt đầu kéo nếu `DataTransfer` rỗng. Facebook cũng làm đúng điều này.
- **`if (from < 0) return` trong `dragover`.** Chỉ phản ứng với phần tử của chính danh sách này. Kéo file từ máy vào danh sách thì bỏ qua.
- **Bản xem trước bằng `useMemo`.** Phần tử đang kéo đã nằm ở vị trí mới trong `preview`, nên `data-index` của từng phần tử trong lúc kéo là vị trí *sau khi* đổi. Đó là lý do `to` vừa là vị trí đích vừa là chỉ số của phần tử đang kéo trong bản xem trước.
- **`key` ổn định** theo `getKey(item)`, để React không tháo/lắp lại phần tử khi đổi chỗ (mất trạng thái `:hover`, ảnh nháy lại).
- **`show()` chỉ gọi `setActive` khi giá trị đổi** và gọi `onToggle` ngoài hàm updater của `setState` (updater có thể chạy hai lần trong StrictMode).
- **`window` nghe `drop` và `dragend` để reset.** Trường hợp kéo bắt đầu trong trang (kéo ảnh của chính trang ra rồi vào) và kết thúc ở nơi khác, bộ đếm có thể lệch; reset ở đây giữ nó về 0.

**Khác bản gốc:** commit chỉ khi `drop`; nhận diện file bằng `types`; reset bộ đếm khi kéo kết thúc ở nơi khác; listener gắn trên phần tử thay vì cả trang (bản gốc phủ cả trang để thả file vào đâu cũng được: tuỳ thiết kế).

## Tại sao không làm cách khác?

**Sao không dùng điểm giữa phần tử làm ngưỡng?** Ngưỡng điểm giữa chạy ổn khi các phần tử cao bằng nhau. Khi một phần tử nhỏ đổi chỗ với phần tử to, sau khi đổi, điểm giữa của phần tử vừa bị đẩy đi có thể lại nằm dưới con trỏ, gây đổi ngược. Ngưỡng theo mép phụ thuộc kích thước **phần tử đang kéo**, nên ổn định với phần tử khác cỡ.

**Sao không dùng Pointer Events thay cho HTML5 DnD?** HTML5 DnD có sẵn ảnh "bóng ma" khi kéo, kéo được sang cửa sổ/ứng dụng khác, nhưng **không chạy trên màn hình cảm ứng** ở nhiều trình duyệt di động. Thư viện như dnd-kit dùng Pointer Events để chạy được ở mọi nơi và hỗ trợ bàn phím. Với chức năng thả file từ máy, HTML5 DnD là cách duy nhất.

**Sao không commit ngay mỗi lần đổi chỗ?** Gọi API lưu thứ tự trong lúc đang kéo sinh ra hàng chục request vô ích và không huỷ được.

## Edge case và cạm bẫy

- **Kéo nhanh.** `dragover` bắn lặp lại theo chu kỳ (cả khi con trỏ đứng yên), không phải mỗi lần chuột nhích. Kéo rất nhanh có thể "nhảy" qua một phần tử; vì so sánh mép theo toạ độ thật nên lần `dragover` tiếp theo trên phần tử mới vẫn bắt kịp.
- **Danh sách cuộn được.** Trình duyệt tự cuộn khi kéo gần mép phần tử cuộn được, nhưng mức hỗ trợ khác nhau. Danh sách dài nên tự viết auto-scroll (xem bài [kéo-thả lịch của Pipedrive](/blogs/web-calendar-drag-drop)).
- **Khả năng truy cập.** Kéo-thả không dùng được bằng bàn phím. Thêm nút "Lên/Xuống" hoặc phím tắt Alt+↑/↓ cho mỗi phần tử.
- **Thả file ra ngoài vùng.** Trình duyệt mặc định **mở file** đó, thay trang hiện tại. Nếu cả trang có thể nhận file, hãy `preventDefault()` cho `dragover`/`drop` ở cấp `window` như Facebook (gắn trên `documentElement`).
- **Kéo thư mục.** `dataTransfer.files` chỉ chứa mục cấp đầu; muốn duyệt thư mục phải dùng `dataTransfer.items[i].webkitGetAsEntry()`.

## Dùng trong dự án

```tsx
function PhotoOrder({ photos, onSave }: { photos: Photo[]; onSave: (p: Photo[]) => void }) {
  const { preview, getItemProps, draggingIndex, isDragging } = useDragReorder({
    items: photos,
    getKey: (p) => p.id,
    direction: 'horizontal',
    onReorder: (next) => onSave(next),
  });
  const drop = useFileDropZone<HTMLDivElement>({ onFiles: (files) => upload(files) });
  return (
    <div ref={drop.ref} className={drop.active ? 'drop-active' : ''}>
      {preview.map((photo, i) => (
        <img key={photo.id} src={photo.thumb} {...getItemProps(i)} className={isDragging && i === draggingIndex ? 'ghost' : ''} />
      ))}
    </div>
  );
}
```

## Kiểm thử

Kéo-thả khó unit test vì phụ thuộc toạ độ thật. Cách đơn giản là bắn `DragEvent` tổng hợp với một `DataTransfer` thật trong trình duyệt (Playwright), đúng như cách demo được kiểm tra.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { expect, test } from '@playwright/test';

test('rê file qua phần tử con: overlay chỉ bật/tắt một lần', async ({ page }) => {
  await page.goto('/#/drag-drop');
  const toggles = await page.evaluate(async () => {
    const zone = document.querySelector('[data-testid=zone]')!;
    const children = zone.querySelectorAll('.dd-chip');
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'anh.jpg', { type: 'image/jpeg' }));
    const fire = (el: Element, type: string) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    fire(zone, 'dragenter');
    let prev: Element = zone;
    for (const c of children) {
      fire(c, 'dragenter'); // enter con trước
      fire(prev, 'dragleave'); // rồi mới leave cha
      prev = c;
    }
    fire(zone, 'drop');
    return document.querySelector('[data-testid=toggles]')!.textContent;
  });
  expect(toggles).toBe('2'); // bật 1 lần, tắt 1 lần khi thả
});

test('kéo chữ không bật overlay', async ({ page }) => {
  await page.goto('/#/drag-drop');
  await page.evaluate(() => {
    const zone = document.querySelector('[data-testid=zone]')!;
    const dt = new DataTransfer();
    dt.setData('text/plain', 'xin chào');
    zone.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await expect(page.getByTestId('toggles')).toHaveText('0');
});
```

:::

## So với thư viện

- **[dnd-kit](https://dndkit.com/)** dùng Pointer Events, có "collision detection" cấu hình được (closestCenter, rectIntersection…), hỗ trợ bàn phím và cảm ứng.
- **[react-dropzone](https://react-dropzone.js.org/)** xử lý vùng thả file, cũng dùng bộ đếm `dragenter`/`dragleave` bên trong.
- **SortableJS** có tuỳ chọn `swapThreshold` và `invertSwap`, cùng ý tưởng "chỉ đổi chỗ khi vượt ngưỡng" như Facebook.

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
- **#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy** (bài này)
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
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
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




