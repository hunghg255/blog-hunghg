---
title: 'Học từ Facebook #318: Đóng ô soạn bài rồi mở lại vẫn còn tệp đang tải: nháp đưa tệp tải dở về trạng thái mới, nhưng dựng lại từ bốn trường nên mất id và GIF thành FILE'
description: 'useResumableComposerViewState là hook của Facebook giữ nháp ô soạn bài khi người dùng đóng hộp thoại, để mở lại thấy đúng chữ và tệp đính kèm. Tệp đang tải hoặc đang chờ không tải tiếp được sau khi ô soạn đóng, nên hook đưa chúng về trạng thái NEW để tải lại. Bài này đọc hook, chỉ ra ba chỗ đáng chú ý (tệp được dựng lại chỉ với bốn trường, mọi kiểu ngoài ảnh và video thành FILE, tệp kéo vào lần nữa không bị lọc trùng) và viết lại thành toDraft/restoreDraft giữ id và kiểu tệp, lọc trùng theo tên, kích thước, thời điểm sửa, và tải lại tệp đã xong khi nháp quá cũ.'
date: '2026-12-24T22:40'
series: facebook
seriesOrder: 318
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-composer-draft-resume.png
tags: ['facebook', 'composer', 'upload', 'react', 'ux']
---

Bạn mở ô soạn bài, gõ vài dòng, thêm năm ảnh. Ảnh thứ hai đang tải được 60% thì bạn lỡ bấm ra ngoài và hộp thoại đóng. Mở lại, bạn mong thấy đủ chữ và năm ảnh. Phần chữ dễ. Phần ảnh khó hơn: việc tải đang chạy đã gắn với hộp thoại vừa đóng, không còn ai nhận kết quả.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), hook `useResumableComposerViewState` lo việc này cho ô soạn bài của giao diện Comet. Nó ngắn, khoảng 50 dòng, và cách nó "đặt lại" tệp tải dở là điều đáng đọc.

> [!TIP]
> **Tóm tắt**
> - Hook giữ nháp trong một `useRef`: `save(viewState)` khi đóng, `get(newMedia?)` khi mở, `clear()` khi đăng xong.
> - Lúc lưu, tệp đang `UPLOADING` hoặc `QUEUED` được dựng lại thành `{ data, file, fileType, state: 'NEW' }`; tệp `DONE` và `FAILED` giữ nguyên.
> - `fileType` chỉ giữ `PHOTO` và `VIDEO`; mọi kiểu khác thành `FILE`. Các trường khác của tệp (id, tiến độ, phiên tải) mất.
> - Lúc mở với tệp mới (kéo thả vào nút mở), tệp mới được nối vào sau tệp cũ và vùng đính kèm chuyển sang `MEDIA`. Không lọc trùng.
> - Nháp chỉ sống trong bộ nhớ: tải lại trang là mất.
> - Bản viết lại giữ nguyên tệp, chỉ đổi trạng thái và xoá tiến độ, phiên tải; lọc tệp trùng theo tên, kích thước và thời điểm sửa; đưa tệp đã xong về tải lại khi nháp nằm quá lâu.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/composer-draft-resume" title="Demo Đóng ô soạn bài rồi mở lại vẫn còn tệp đang tải" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/composer-draft-resume" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/composerDraft.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/composerDraft.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Ô soạn trong demo có năm tệp: một ảnh đã tải xong, một ảnh đang tải 60%, một video đang chờ, một GIF đang tải 30% và một PDF tải lỗi. Bấm "Đóng ô soạn" rồi "Mở lại": bản gốc hiện ảnh, video và GIF về `NEW`, mất id, và GIF thành `FILE`; bản mới giữ id `a2`, `a3`, `a4` và kiểu `GIF`. Bấm "Kéo lại ảnh chợ đêm vào": bản gốc có thêm một bản sao `cho-dem.jpg` (sáu tệp), bản mới báo bỏ tệp trùng. "Đợi 2 giờ rồi mở lại" giả lập nháp nằm lâu: bản mới đưa ảnh đã xong về tải lại vì id trên server có thể đã hết hạn. Ô 'Số tệp (gốc / mới)' và 'Tệp mất id (gốc / mới)' tóm lại khác biệt.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// useResumableComposerViewState (rút gọn, tên đặt lại)
function toResumable(view) {
  const media = view.mediaAttachments?.map((a) => {
    if (a.state !== 'UPLOADING' && a.state !== 'QUEUED') return a;
    const fileType = a.fileType === 'PHOTO' || a.fileType === 'VIDEO' ? a.fileType : 'FILE';
    return { data: a.data, file: a.file, fileType, state: 'NEW' };
  });
  return { ...view, mediaAttachments: media };
}

function useResumableComposerViewState() {
  const saved = useRef(null);
  return {
    saveResumableViewState: (view) => { saved.current = view != null ? toResumable(view) : null; },
    clearResumableViewState: () => { saved.current = null; },
    getResumableViewState: (incoming) => {
      const base = saved.current ?? createEmptyComposerViewState();
      return incoming != null
        ? { ...base, attachmentArea: { activeAttachmentType: 'MEDIA' },
            mediaAttachments: (base.mediaAttachments || []).concat(incoming) }
        : base;
    },
  };
}
```

Bản thật viết `switch` ba nhánh `PHOTO`, `VIDEO`, `default`, mỗi nhánh trả một object bốn trường; tôi gộp lại cho gọn.

## Bên trong: "tải lại từ đầu" là một trạng thái

**Vì sao không giữ `UPLOADING`.** Việc tải được điều phối bởi component ô soạn: nó đọc tệp `NEW`, tạo phiên tải, cập nhật tiến độ, chuyển sang `DONE`. Khi hộp thoại đóng, component bị gỡ và việc tải mất người nhận. Nếu nháp giữ `UPLOADING`, ô soạn mở lại sẽ hiện thanh tiến độ không bao giờ chạy. Đưa về `NEW` là cách gọn để nói "hãy tải lại tệp này": ô soạn mở lại xử lý nó như tệp vừa được chọn. `QUEUED` cũng vậy, vì hàng đợi tải đã chết theo hộp thoại.

**`DONE` và `FAILED` giữ nguyên.** Tệp đã xong có id trên server, mở lại là dùng được ngay. Tệp lỗi giữ trạng thái lỗi để người dùng tự bấm thử lại; nháp không tự thử lại thay họ.

**Dựng lại từ bốn trường.** `{ data, file, fileType, state }` là toàn bộ tệp sau khi lưu. Theo tôi đoán, `data` là phần xem trước (object URL hay ảnh thu nhỏ) và `file` là đối tượng `File`. Những trường khác mà tệp đang tải có thể mang theo (id dùng làm key danh sách, tiến độ, id phiên tải, chú thích, thẻ người) đều mất. Tiến độ và phiên tải nên mất; id và những gì người dùng đã nhập cho tệp thì không. Nếu danh sách đính kèm dùng id làm `key`, React sẽ coi tệp mở lại là phần tử mới.

**Kiểu tệp bị ép.** `PHOTO` và `VIDEO` giữ nguyên, mọi kiểu khác thành `FILE`. Tôi đoán đây là chủ ý: luồng tải lại có thể chỉ biết ba loại. Nhưng tệp `DONE` thì giữ kiểu gốc, nên sau khi mở lại, hai GIF trong cùng ô soạn có thể mang hai kiểu khác nhau tuỳ lúc đóng chúng đã tải xong hay chưa.

**Nối tệp mới.** `get(incoming)` dùng khi người dùng kéo thả tệp vào nút mở ô soạn. Tệp mới nối vào sau, không so với tệp đã có. Người dùng kéo lại đúng ảnh đang tải dở (vì tưởng nó đã mất) sẽ có hai bản.

**Chỉ trong bộ nhớ.** `useRef` sống theo component chứa hook, thường là một component ở cấp trang. Tải lại trang hay chuyển sang tab khác của ứng dụng là mất nháp. Với tệp thì cũng khó làm khác: `File` không lưu vào `localStorage` được.

## Viết lại

::: spoiler `src/lib/composerDraft.ts`: bản mô phỏng để so, và toDraft/restoreDraft
```ts /**
 * Đóng ô soạn bài rồi mở lại vẫn còn nội dung, kể cả tệp đang tải dở: bản viết lại ý tưởng của
 * useResumableComposerViewState (Facebook). Viết lại từ đầu.
 * Tệp đang tải hay đang chờ không tải tiếp được sau khi ô soạn đóng, nên nháp đưa chúng về trạng
 * thái "mới" để tải lại từ đầu khi mở.
 */

export type AttachmentState = 'NEW' | 'QUEUED' | 'UPLOADING' | 'DONE' | 'FAILED';

export interface FileInfo {
  name: string;
  size: number;
  lastModified: number;
}

export interface Attachment {
  /** Khoá ổn định cho danh sách (React key). */
  id: string;
  /** PHOTO, VIDEO, FILE, GIF, AUDIO… */
  fileType: string;
  state: AttachmentState;
  file: FileInfo;
  /** 0..1 khi đang tải. */
  progress?: number;
  /** Phiên tải trên server, chết theo ô soạn. */
  uploadSession?: string;
  /** Id tệp đã tải xong trên server. */
  serverId?: string;
}

export interface ComposerState {
  text: string;
  attachments: Attachment[];
  activeArea: 'MEDIA' | null;
}

export const emptyComposer = (): ComposerState => ({ text: '', attachments: [], activeArea: null });

/* ---------------- Mô phỏng bản gốc ---------------- */

/**
 * Tệp đang tải hoặc đang chờ được dựng lại chỉ với bốn trường; loại tệp ngoài ảnh và video đều thành
 * FILE. Các trường khác (id, tiến độ, phiên tải) mất.
 */
export function legacySave(state: ComposerState): ComposerState {
  return {
    ...state,
    attachments: state.attachments.map((a) => {
      if (a.state !== 'UPLOADING' && a.state !== 'QUEUED') return a;
      const fileType = a.fileType === 'PHOTO' ? 'PHOTO' : a.fileType === 'VIDEO' ? 'VIDEO' : 'FILE';
      return { file: a.file, fileType, state: 'NEW' } as Attachment;
    }),
  };
}

/** Mở lại: lấy nháp (hoặc ô trống), nối thêm tệp vừa kéo vào nếu có. Không lọc trùng. */
export function legacyRestore(saved: ComposerState | null, incoming?: Attachment[]): ComposerState {
  const base = saved ?? emptyComposer();
  return incoming ? { ...base, activeArea: 'MEDIA', attachments: [...base.attachments, ...incoming] } : base;
}

/* ---------------- Bản viết lại ---------------- */

export interface Draft {
  state: ComposerState;
  savedAt: number;
}

/** Lưu nháp: tệp dở dang về NEW, giữ nguyên id và loại tệp, xoá tiến độ và phiên tải. */
export function toDraft(state: ComposerState, now: number): Draft {
  return {
    savedAt: now,
    state: {
      ...state,
      attachments: state.attachments.map((a) =>
        a.state === 'UPLOADING' || a.state === 'QUEUED' ? { ...a, state: 'NEW', progress: undefined, uploadSession: undefined } : a,
      ),
    },
  };
}

export const fingerprint = (f: FileInfo) => `${f.name}\u0000${f.size}\u0000${f.lastModified}`;

export interface RestoreOptions {
  now: number;
  /** Tệp đã tải xong quá lâu thì coi như phải tải lại (id trên server có thể đã hết hạn). */
  doneTtlMs?: number;
}

export interface RestoreResult {
  state: ComposerState;
  /** Tệp kéo vào trùng với tệp đã có trong nháp, bị bỏ qua. */
  duplicates: string[];
  /** Tệp đã xong nhưng quá hạn, được đưa về NEW. */
  expired: string[];
}

/** Mở lại từ nháp, nối tệp mới mà bỏ tệp trùng, và đưa tệp đã xong quá hạn về NEW. */
export function restoreDraft(draft: Draft | null, incoming: Attachment[] = [], options: RestoreOptions): RestoreResult {
  const base = draft?.state ?? emptyComposer();
  const expired: string[] = [];
  const tooOld = draft !== null && options.doneTtlMs !== undefined && options.now - draft.savedAt > options.doneTtlMs;
  const kept = base.attachments.map((a) => {
    if (tooOld && a.state === 'DONE') {
      expired.push(a.file.name);
      return { ...a, state: 'NEW' as const, serverId: undefined };
    }
    return a;
  });
  const seen = new Set(kept.map((a) => fingerprint(a.file)));
  const duplicates: string[] = [];
  const added: Attachment[] = [];
  for (const a of incoming) {
    const key = fingerprint(a.file);
    if (seen.has(key)) duplicates.push(a.file.name);
    else {
      seen.add(key);
      added.push(a);
    }
  }
  const attachments = [...kept, ...added];
  return {
    state: { ...base, attachments, activeArea: added.length || (incoming.length && attachments.length) ? 'MEDIA' : base.activeArea },
    duplicates,
    expired,
  };
}

/** Những tệp cần tải (lại) khi mở ô soạn. */
export const needsUpload = (s: ComposerState) => s.attachments.filter((a) => a.state === 'NEW').map((a) => a.file.name);
```
:::

## Đi qua code

**`Attachment`** có `id`, `fileType`, `state`, `file` (tên, kích thước, thời điểm sửa) và các trường tuỳ chọn `progress`, `uploadSession`, `serverId`. `ComposerState` gồm chữ, danh sách tệp và vùng đang mở.

**`legacySave`, `legacyRestore`** chép hook gốc trên các kiểu này. Vì kiểu ở đây không có `data`, bản mô phỏng giữ `file`, `fileType`, `state`, và để test thấy được việc mất `id`.

**`toDraft(state, now)`** dùng spread để giữ mọi trường của tệp, chỉ đổi `state` về `NEW` và xoá `progress`, `uploadSession` với tệp đang tải hoặc đang chờ. `savedAt` ghi lúc lưu.

**`fingerprint(file)`** là tên, kích thước và `lastModified` nối bằng ký tự `\u0000`. Ba trường này có sẵn trên `File` mà không cần đọc nội dung; trùng cả ba thì gần như chắc là cùng một tệp.

**`restoreDraft(draft, incoming, { now, doneTtlMs })`**:

- Lấy nháp hoặc ô soạn trống.
- Nếu nháp cũ hơn `doneTtlMs`, đưa tệp `DONE` về `NEW` và xoá `serverId`, ghi tên vào `expired`.
- Duyệt tệp mới: trùng dấu vân tay với tệp đã có thì ghi vào `duplicates`, không thì thêm.
- Chuyển vùng đính kèm sang `MEDIA` khi có tệp mới (kể cả khi tệp mới đều trùng mà ô soạn đã có tệp).

Kết quả trả về cả hai danh sách để giao diện báo cho người dùng.

**`needsUpload(state)`** trả tên các tệp `NEW`, tức là việc ô soạn phải làm ngay khi mở.

## Tại sao không làm cách khác?

**Giữ việc tải chạy tiếp khi hộp thoại đóng.** Đưa hàng đợi tải ra ngoài component, vào một module sống theo trang. Đóng hộp thoại thì việc tải vẫn chạy, mở lại thì đọc tiến độ từ module. Đây là cách tốt hơn nếu làm được, và bài [#62](/blogs/facebook-resumable-upload) có cách tải tiếp theo từng đoạn. Nhưng nó cần quyết định khi nào huỷ việc tải của một nháp bị bỏ hẳn; đặt lại về `NEW` thì không cần quyết định gì.

**Lưu nháp vào IndexedDB.** `File` và `Blob` lưu được vào IndexedDB qua structured clone, nên nháp có thể sống qua lần tải lại trang. Cần dọn nháp cũ, và cần hỏi người dùng hay ít nhất báo cho họ, vì ảnh riêng tư nằm lại trên máy. `toDraft` trả về dữ liệu thuần, lưu được nguyên như vậy.

**Lọc trùng bằng băm nội dung.** Chính xác hơn nhưng phải đọc cả tệp (video vài trăm MB). Tên, kích thước, thời điểm sửa đủ cho trường hợp người dùng kéo lại đúng tệp đó.

**Giữ `serverId` mãi.** Tệp tạm trên server thường có hạn; dùng id đã hết hạn thì bài đăng lỗi lúc bấm Đăng. Không biết hạn thật thì chọn một ngưỡng an toàn, ở đây một giờ.

## Edge case và cạm bẫy

- **Object URL xem trước.** Nếu `data` là `URL.createObjectURL(file)`, nhớ thu hồi khi nháp bị xoá hẳn, không thu hồi khi chỉ đóng hộp thoại, nếu không ảnh xem trước vỡ khi mở lại.
- **Tệp bị sửa trên đĩa giữa hai lần.** `lastModified` khác nên không bị coi là trùng, đúng mong muốn.
- **Tệp tải lỗi được kéo lại.** Tệp `FAILED` vẫn ở trong nháp với cùng dấu vân tay, nên bản kéo lại bị coi là trùng. Nếu muốn kéo lại là thử lại, xử lý trùng với `FAILED` bằng cách thay tệp cũ.
- **Tệp đã xong rồi bị đưa về `NEW`.** Ô soạn sẽ tải lại; nếu server khử trùng theo nội dung, việc tải lại có thể nhanh, nếu không thì tốn băng thông.
- **Hai ô soạn.** Nháp theo một ref; trang có ô soạn bài và ô bình luận cần nháp riêng cho mỗi cái.

## Dùng trong dự án

```tsx
import { useRef } from 'react';
import { restoreDraft, toDraft, type Attachment, type ComposerState, type Draft } from './lib/composerDraft';

export function useComposerDraft() {
  const draft = useRef<Draft | null>(null);
  return {
    save(state: ComposerState) {
      draft.current = toDraft(state, Date.now());
    },
    open(incoming: Attachment[] = []) {
      const r = restoreDraft(draft.current, incoming, { now: Date.now(), doneTtlMs: 60 * 60 * 1000 });
      if (r.duplicates.length) toast(`Đã có sẵn: ${r.duplicates.join(', ')}`);
      return r.state;
    },
    clear() {
      draft.current = null;
    },
  };
}
```

`toast` là hàm của dự án. Ô soạn mở lại gọi tải cho mọi tệp `NEW` như với tệp vừa chọn.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { legacyRestore, legacySave, needsUpload, restoreDraft, toDraft, type ComposerState } from './composerDraft';

const f = (name: string, size: number) => ({ name, size, lastModified: 1 });
const state: ComposerState = {
  text: 'Đà Lạt',
  activeArea: 'MEDIA',
  attachments: [
    { id: 'a1', fileType: 'PHOTO', state: 'DONE', file: f('a.jpg', 100), serverId: 's1' },
    { id: 'a2', fileType: 'PHOTO', state: 'UPLOADING', file: f('b.jpg', 200), progress: 0.6, uploadSession: 'u2' },
    { id: 'a3', fileType: 'GIF', state: 'QUEUED', file: f('c.gif', 50) },
    { id: 'a4', fileType: 'FILE', state: 'FAILED', file: f('d.pdf', 10) },
  ],
};

describe('composerDraft', () => {
  it('bản gốc: tệp dở dang mất id, GIF thành FILE, DONE và FAILED giữ nguyên', () => {
    const r = legacyRestore(legacySave(state));
    expect(r.attachments.map((a) => [a.id, a.fileType, a.state])).toEqual([
      ['a1', 'PHOTO', 'DONE'],
      [undefined, 'PHOTO', 'NEW'],
      [undefined, 'FILE', 'NEW'],
      ['a4', 'FILE', 'FAILED'],
    ]);
  });

  it('bản mới: giữ id và kiểu, xoá tiến độ và phiên tải', () => {
    const d = toDraft(state, 0);
    const b = d.state.attachments[1];
    expect([b.id, b.state, b.progress, b.uploadSession]).toEqual(['a2', 'NEW', undefined, undefined]);
    expect(d.state.attachments[2].fileType).toBe('GIF');
  });

  it('kéo lại tệp đã có: bản gốc nhân đôi, bản mới bỏ qua', () => {
    const again = [{ id: 'x', fileType: 'PHOTO', state: 'NEW' as const, file: f('b.jpg', 200) }];
    expect(legacyRestore(legacySave(state), again).attachments).toHaveLength(5);
    const r = restoreDraft(toDraft(state, 0), again, { now: 0 });
    expect(r.state.attachments).toHaveLength(4);
    expect(r.duplicates).toEqual(['b.jpg']);
  });

  it('nháp quá hạn: tệp đã xong phải tải lại', () => {
    const r = restoreDraft(toDraft(state, 0), [], { now: 7_200_000, doneTtlMs: 3_600_000 });
    expect(r.expired).toEqual(['a.jpg']);
    expect(needsUpload(r.state)).toEqual(['a.jpg', 'b.jpg', 'c.gif']);
  });

  it('không có nháp: ô soạn trống, tệp mới mở vùng MEDIA', () => {
    const r = restoreDraft(null, [{ id: 'n', fileType: 'PHOTO', state: 'NEW', file: f('n.jpg', 1) }], { now: 0 });
    expect(r.state.text).toBe('');
    expect(r.state.activeArea).toBe('MEDIA');
  });
});
```
:::

## So với thư viện và chuẩn web

- **Uppy** có plugin Golden Retriever lưu tệp đang chọn vào IndexedDB và service worker để khôi phục sau khi tải lại trang, đúng phần mà hook gốc bỏ qua.
- **tus** (giao thức tải tiếp) cho phép tiếp tục một lần tải từ byte đã nhận thay vì tải lại từ đầu, nếu giữ được URL phiên tải.
- **IndexedDB** lưu được `File` và `Blob` qua structured clone; `localStorage` chỉ lưu chuỗi.
- **File System Access API** (`FileSystemFileHandle`) cho phép lưu handle của tệp và xin quyền đọc lại sau, ở trình duyệt hỗ trợ, thay vì lưu cả nội dung.
- Trong series: [Composer dạng plugin, mỗi plugin tự lo phần mình](/blogs/facebook-plugin-composer), [Hàng đợi tải ảnh có thu nhỏ, thử lại chen lên đầu](/blogs/facebook-photo-upload-queue), [Upload video tiếp tục được khi rớt mạng](/blogs/facebook-resumable-upload).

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
- **#318 Nháp ô soạn bài giữ tệp đang tải** (bài này)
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




