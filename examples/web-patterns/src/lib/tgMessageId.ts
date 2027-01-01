/**
 * ID tin nhắn có chỗ chừa: giữa hai tin server liền nhau còn 131.072 chỗ cho tin chưa gửi và tin cục bộ.
 * Theo cách xếp bit của MessageId trong TDLib (td/telegram/MessageId.h). Viết lại từ đầu cho số của JavaScript.
 *
 *   | 31 bit: id server | 17 bit: thứ tự cục bộ | 0 | 2 bit: loại |
 */
const SERVER_STEP = 2 ** 20;
const SLOT = 8;
export const Kind = { Server: 0, Unsent: 1, Local: 2 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

// 31 + 20 = 51 bit, vẫn vừa số nguyên an toàn 53 bit của JavaScript. Nhưng << và & chỉ làm việc với 32 bit,
// nên ở đây dùng phép nhân, chia lấy dư thay cho phép bit.
export const fromServer = (serverId: number) => serverId * SERVER_STEP;
export const serverIdOf = (id: number) => Math.floor(id / SERVER_STEP);
export const kindOf = (id: number) => (id % SERVER_STEP === 0 ? Kind.Server : ((id % 4) as Kind));

/** ID nhỏ nhất thuộc loại `kind` và lớn hơn `id`. */
export function nextAfter(id: number, kind: Kind) {
  if (kind === Kind.Server) return (serverIdOf(id) + 1) * SERVER_STEP;
  const next = Math.floor((id + SLOT - kind) / SLOT) * SLOT + kind;
  if (serverIdOf(next) !== serverIdOf(id)) throw new Error('Hết chỗ giữa hai tin server');
  return next;
}

/** Danh sách luôn xếp theo id, nên chèn là tìm nhị phân, không cần trường "vị trí" nào khác. */
export function insertSorted(ids: number[], id: number) {
  let low = 0;
  let high = ids.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (ids[middle] < id) low = middle + 1;
    else high = middle;
  }
  if (ids[low] !== id) ids.splice(low, 0, id);
  return low;
}
