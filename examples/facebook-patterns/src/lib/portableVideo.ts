/**
 * Một video, nhiều "chỗ" (place): bảng tin, cửa sổ nổi, chế độ xem lớn.
 * Chỉ có một thẻ <video>; nó được dời sang chỗ đang "giữ" video mà không
 * tải lại, không tua về đầu. Ý tưởng từ GlobalVideoPortsManager của Facebook;
 * đây là bản viết lại, không phải mã của Meta.
 */

export interface Place {
  id: string;
  videoId: string | null;
  /** Số thứ tự lúc chỗ này được thêm; cập nhật lại không đổi số. */
  seq: number;
  /** Khác null: chỗ đã gỡ nhưng còn giữ tạm để video chưa bị huỷ. */
  unlinkedAt: number | null;
}

export interface VideoState {
  id: string;
  preferredPlaceId: string | null;
}

export interface PortsState {
  places: ReadonlyMap<string, Place>;
  videos: ReadonlyMap<string, VideoState>;
  nextSeq: number;
}

/** Bản gốc xuất hằng số này: chỗ đã gỡ được giữ tạm 10 giây. */
export const UNLINKED_PLACE_TIMEOUT_MS = 10_000;

export function createPorts(): PortsState {
  return { places: new Map(), videos: new Map(), nextSeq: 0 };
}

const isUnlinked = (p: Place) => p.unlinkedAt !== null;

export function borrowers(s: PortsState, videoId: string, includeUnlinked = false): Place[] {
  return [...s.places.values()].filter((p) => p.videoId === videoId && (includeUnlinked || !isUnlinked(p)));
}

/** Thêm hoặc cập nhật một chỗ. Chỗ mới nhận số thứ tự kế tiếp; chỗ cũ giữ số. */
export function addOrUpdatePlace(s: PortsState, placeId: string, videoId: string | null): PortsState {
  const places = new Map(s.places);
  const videos = new Map(s.videos);
  const existing = places.get(placeId) ?? null;
  const keepSeq = existing !== null && !isUnlinked(existing);
  const seq = keepSeq ? existing.seq : s.nextSeq;
  const nextSeq = keepSeq ? s.nextSeq : s.nextSeq + 1;

  if (videoId !== null) {
    // Có chỗ thật mượn video rồi thì bỏ các chỗ tạm giữ.
    for (const p of borrowers(s, videoId, true)) if (isUnlinked(p) && p.id !== placeId) places.delete(p.id);
  }
  places.set(placeId, { id: placeId, videoId, seq, unlinkedAt: null });

  const previous = existing?.videoId ?? null;
  if (previous !== null && previous !== videoId) {
    const left = [...places.values()].some((p) => p.videoId === previous);
    if (!left) videos.delete(previous);
  }
  if (videoId !== null && !videos.has(videoId)) videos.set(videoId, { id: videoId, preferredPlaceId: null });
  return { places, videos, nextSeq };
}

/**
 * Gỡ một chỗ. Nếu đó là chỗ cuối còn giữ video thì không xoá hẳn mà đánh dấu
 * "đã gỡ": lúc chuyển trang, chỗ cũ thường unmount trước khi chỗ mới mount.
 */
export function removePlace(s: PortsState, placeId: string, now: number, keepLast = true): PortsState {
  const p = s.places.get(placeId);
  if (!p) return s;
  const places = new Map(s.places);
  const videos = new Map(s.videos);
  const others = p.videoId === null ? [] : borrowers(s, p.videoId).filter((x) => x.id !== placeId);
  if (p.videoId !== null && others.length === 0 && keepLast && !isUnlinked(p)) {
    places.set(placeId, { ...p, unlinkedAt: now });
  } else {
    places.delete(placeId);
    if (p.videoId !== null && ![...places.values()].some((x) => x.videoId === p.videoId)) videos.delete(p.videoId);
  }
  return { places, videos, nextSeq: s.nextSeq };
}

export function setPreferredPlace(s: PortsState, videoId: string, placeId: string | null): PortsState {
  const v = s.videos.get(videoId);
  if (!v) return s;
  const valid = placeId !== null && s.places.get(placeId)?.videoId === videoId ? placeId : null;
  const videos = new Map(s.videos);
  videos.set(videoId, { ...v, preferredPlaceId: valid });
  return { ...s, videos };
}

/** Chỗ đang hiển thị video: chỗ được ưu tiên nếu còn, không thì chỗ thêm sau cùng. */
export function currentPlace(s: PortsState, videoId: string): Place | null {
  const v = s.videos.get(videoId);
  if (!v) return null;
  const list = borrowers(s, videoId).sort((a, b) => a.seq - b.seq);
  return list.find((p) => p.id === v.preferredPlaceId) ?? list[list.length - 1] ?? null;
}

/** Xoá chỗ tạm giữ quá hạn, cùng video không còn ai giữ. */
export function pruneUnlinked(s: PortsState, now: number, timeoutMs = UNLINKED_PLACE_TIMEOUT_MS): PortsState {
  const expired = [...s.places.values()].filter((p) => isUnlinked(p) && now - (p.unlinkedAt as number) >= timeoutMs);
  if (expired.length === 0) return s;
  const places = new Map(s.places);
  const videos = new Map(s.videos);
  for (const p of expired) places.delete(p.id);
  for (const id of [...videos.keys()]) if (![...places.values()].some((p) => p.videoId === id)) videos.delete(id);
  return { places, videos, nextSeq: s.nextSeq };
}

/* ---------- Dời phần tử DOM mà không mất trạng thái ---------- */

export type MoveMethod = 'moveBefore' | 'insertBefore';

type MoveCapable = Node & { moveBefore?: (node: Node, child: Node | null) => void };

/**
 * Dời `el` vào `parent`. Có Element.moveBefore (Chrome 133+) thì dùng: phần tử
 * giữ nguyên trạng thái kể cả iframe. Không có thì insertBefore đồng bộ: thẻ
 * <video> bị gỡ rồi gắn lại trong cùng một tác vụ nên vẫn tiếp tục phát.
 */
export function moveElement(el: Element, parent: Element, before: Node | null = null, allowMoveBefore = true): MoveMethod {
  const p = parent as MoveCapable;
  if (allowMoveBefore && typeof p.moveBefore === 'function' && el.isConnected && parent.isConnected) {
    try {
      p.moveBefore(el, before);
      return 'moveBefore';
    } catch {
      // khác document hoặc không hợp lệ: rơi xuống cách cũ
    }
  }
  parent.insertBefore(el, before);
  return 'insertBefore';
}
