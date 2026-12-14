/**
 * Dòng thay thế cho tin nhắn đã bị thu hồi: "Bạn đã thu hồi một tin nhắn", "Lan đã thu hồi một tin nhắn" hoặc
 * "Một người liên hệ đã thu hồi tin nhắn".
 *
 * - Người được nêu tên là người thu hồi (`unsender`) nếu có, không thì là tác giả.
 * - Tên lấy theo một thứ tự duy nhất cho mọi nơi hiển thị: biệt danh trong cuộc trò chuyện, tên ngắn trong danh
 *   bạ, tên ngắn rồi tên đầy đủ đi kèm sự kiện thu hồi. Chuỗi rỗng hoặc chỉ có khoảng trắng bị bỏ qua.
 * - `surface` chỉ đổi cách hiển thị (khung chat hay dòng xem trước trong danh sách), không đổi cách chọn tên, nên hai
 *   nơi luôn nói cùng một người.
 * - Kết quả có `source` cho biết tên lấy từ đâu, tiện kiểm thử và ghi log.
 *
 * `legacy: true` tái hiện bản gốc: khung chat dùng đủ thứ tự trên, còn dòng xem trước chỉ nhận một mã người và
 * chỉ tra tên ngắn trong danh bạ, không biết biệt danh hay tên đi kèm sự kiện; `'   '` vẫn được coi là có tên.
 *
 * Ý tưởng từ RemovedMessageTombstoneContent của Facebook. Đây là bản viết lại.
 */

export interface Person {
  id: string;
  shortName?: string;
  name?: string;
}

export interface RemovedMessage {
  threadId: string;
  author: string;
  unsender?: Person;
}

export interface LabelContext {
  viewerId: string;
  /** danh bạ theo mã người */
  people: Map<string, Person>;
  /** biệt danh theo cuộc trò chuyện rồi theo mã người */
  nicknames: Map<string, Record<string, string>>;
  wording?: 'unsend' | 'remove';
}

export type NameSource = 'self' | 'nickname' | 'contact' | 'unsender-short' | 'unsender-name' | 'unknown';

export interface UnsentLabel {
  text: string;
  source: NameSource;
  name?: string;
}

const present = (s: string | undefined): s is string => typeof s === 'string' && s.trim() !== '';

function sentence(source: NameSource, name: string | undefined, wording: 'unsend' | 'remove'): string {
  const verb = wording === 'unsend' ? 'thu hồi' : 'gỡ';
  if (source === 'self') return `Bạn đã ${verb} một tin nhắn`;
  if (source === 'unknown')
    return wording === 'unsend' ? 'Một người liên hệ đã thu hồi tin nhắn' : 'Người liên hệ đã gỡ một tin nhắn';
  return `${name} đã ${verb} một tin nhắn`;
}

export function resolveActor(msg: RemovedMessage, ctx: LabelContext): { source: NameSource; name?: string } {
  const actor = msg.unsender?.id || msg.author;
  if (actor === ctx.viewerId) return { source: 'self' };
  const candidates: [NameSource, string | undefined][] = [
    ['nickname', ctx.nicknames.get(msg.threadId)?.[actor]],
    ['contact', ctx.people.get(actor)?.shortName],
    ['unsender-short', msg.unsender?.shortName],
    ['unsender-name', msg.unsender?.name],
  ];
  for (const [source, name] of candidates) if (present(name)) return { source, name: name.trim() };
  return { source: 'unknown' };
}

export function unsentLabel(
  msg: RemovedMessage,
  ctx: LabelContext,
  opts: { surface?: 'thread' | 'snippet'; legacy?: boolean } = {},
): UnsentLabel {
  const wording = ctx.wording ?? 'unsend';
  if (opts.legacy) return legacyLabel(msg, ctx, opts.surface ?? 'thread', wording);
  const { source, name } = resolveActor(msg, ctx);
  return { text: sentence(source, name, wording), source, name };
}

function legacyLabel(
  msg: RemovedMessage,
  ctx: LabelContext,
  surface: 'thread' | 'snippet',
  wording: 'unsend' | 'remove',
): UnsentLabel {
  if (surface === 'snippet') {
    // bản gốc: hàm cho dòng xem trước nhận một mã người (ở đây là tác giả), tra danh bạ, hết
    const id = msg.author;
    if (id === ctx.viewerId) return { text: sentence('self', undefined, wording), source: 'self' };
    const short = ctx.people.get(id)?.shortName;
    if (short) return { text: sentence('contact', short, wording), source: 'contact', name: short };
    return { text: sentence('unknown', undefined, wording), source: 'unknown' };
  }
  const actor = msg.unsender?.id || msg.author;
  if (actor === ctx.viewerId) return { text: sentence('self', undefined, wording), source: 'self' };
  const chain: [NameSource, string | undefined][] = [
    ['nickname', ctx.nicknames.get(msg.threadId)?.[actor]],
    ['contact', ctx.people.get(actor)?.shortName],
    ['unsender-short', msg.unsender?.shortName],
    ['unsender-name', msg.unsender?.name],
  ];
  for (const [source, name] of chain) if (name) return { text: sentence(source, name, wording), source, name };
  return { text: sentence('unknown', undefined, wording), source: 'unknown' };
}
