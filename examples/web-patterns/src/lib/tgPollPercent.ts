/**
 * Làm tròn phần trăm bình chọn: bằng phiếu thì bằng phần trăm, và tổng không bao giờ quá 100.
 * Theo cách PollManager::get_vote_percentage của TDLib. Viết lại từ đầu.
 */
export function pollPercents(votes: readonly number[]) {
  const total = votes.reduce((sum, count) => sum + count, 0);
  if (!total) return votes.map(() => 0);

  const percents = votes.map((count) => Math.floor((count * 100) / total));
  let left = 100 - percents.reduce((sum, percent) => sum + percent, 0);

  // các lựa chọn bằng phiếu đi thành một nhóm: cùng được cộng, hoặc cùng không
  const groups = new Map<number, number[]>();
  votes.forEach((count, i) => groups.set(count, [...(groups.get(count) ?? []), i]));

  const candidates = [...groups]
    .map(([count, members]) => {
      const floor = percents[members[0]];
      // còn thiếu bao nhiêu (tính theo phần của `total`) thì lên được số nguyên kế tiếp
      return { members, floor, gap: (floor + 1) * total - count * 100 };
    })
    .filter(({ gap, floor }) => {
      if (gap * 2 > total) return false; // phần lẻ dưới một nửa: cộng lên là làm tròn sai chiều
      return !(gap * 2 === total && floor >= 50); // đúng một nửa thì làm tròn về phía 50%
    })
    .sort((a, b) => a.gap - b.gap || b.members.length - a.members.length || a.members[0] - b.members[0]);

  for (const { members } of candidates) {
    if (members.length > left) continue; // không đủ cho cả nhóm thì bỏ qua, không chia cho một nửa nhóm
    for (const i of members) percents[i]++;
    left -= members.length;
  }
  return percents;
}

/** Làm tròn từng số một: dễ viết, tổng có thể là 99 hoặc 102. */
export const naivePercents = (votes: readonly number[]) => {
  const total = votes.reduce((sum, count) => sum + count, 0);
  return votes.map((count) => (total ? Math.round((count * 100) / total) : 0));
};

/** Phần dư lớn nhất: tổng luôn đúng 100, nhưng hai lựa chọn bằng phiếu có thể khác phần trăm. */
export function largestRemainder(votes: readonly number[]) {
  const total = votes.reduce((sum, count) => sum + count, 0);
  if (!total) return votes.map(() => 0);
  const percents = votes.map((count) => Math.floor((count * 100) / total));
  const order = votes.map((count, i) => ({ i, rest: (count * 100) % total })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  const left = 100 - percents.reduce((sum, percent) => sum + percent, 0);
  for (const { i } of order.slice(0, left)) percents[i]++;
  return percents;
}
