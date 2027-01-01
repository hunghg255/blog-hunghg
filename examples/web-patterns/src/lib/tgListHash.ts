/**
 * Một số 64 bit đại diện cho cả danh sách: client gửi số này, server trả lời "không đổi" nếu trùng.
 * Cùng kiểu với get_vector_hash của TDLib (td/telegram/misc.cpp). Hằng số dịch bit là của giao thức Telegram.
 */
const u64 = (value: bigint) => BigInt.asUintN(64, value);

/** Mỗi bước trộn tổng cũ rồi mới cộng số mới, nên đổi chỗ hai phần tử là ra kết quả khác. */
export function listHash(numbers: Iterable<bigint | number>) {
  let acc = 0n;
  for (const number of numbers) {
    acc ^= acc >> 21n;
    acc ^= u64(acc << 35n);
    acc ^= acc >> 4n;
    acc = u64(acc + BigInt(number));
  }
  return acc;
}

export interface Item {
  id: number;
  /** tăng mỗi khi nội dung phần tử đổi */
  version: number;
}

/** Băm cả id lẫn phiên bản: chỉ băm id thì sửa tên một bộ sticker sẽ không ai biết. */
export const itemsHash = (items: readonly Item[]) => listHash(items.flatMap((item) => [item.id, item.version]));

export type Reply<T> = { kind: 'notModified' } | { kind: 'full'; items: T[] };

export function answer<T extends Item>(current: readonly T[], clientHash: bigint): Reply<T> {
  // 0 nghĩa là "tôi chưa có gì". Danh sách rỗng cũng băm ra 0, nên phải xét riêng
  if (clientHash !== 0n && clientHash === itemsHash(current)) return { kind: 'notModified' };
  return { kind: 'full', items: [...current] };
}
