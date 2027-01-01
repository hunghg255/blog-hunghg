/**
 * Bốn emoji để hai người đọc cho nhau nghe, và vì sao phải "cam kết trước". Ý tưởng từ cuộc gọi của Telegram
 * (Web K: lib/calls/helpers/getEmojisFingerprint.ts, TDLib: tde2e/td/e2e/Encryption.md). Viết lại từ đầu.
 * Khoá ở đây nhỏ tới mức đồ chơi, để tấn công chạy xong trong vài giây. Đừng dùng cho việc thật.
 */
export const TOY_P = 2305843009213693951n; // 2^61 − 1, số nguyên tố
export const TOY_G = 7n;
export const EMOJI = [...'🍎🍌🍇🍓🍒🍑🍍🥝🍋🍉🥥🥕🌽🍄🌰🍞🧀🍔🍟🍕🌭🍿🍩🍪🎂🍫🍭🍯🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐔🐧🐦🦆🦉🐴🦄🐝🐛🦋🐌🐞🐢🐍🐙🦀🐬'];

export function powMod(base: bigint, exponent: bigint) {
  let result = 1n;
  let factor = base % TOY_P;
  for (let rest = exponent; rest > 0n; rest >>= 1n) {
    if (rest & 1n) result = (result * factor) % TOY_P;
    factor = (factor * factor) % TOY_P;
  }
  return result;
}

/** Hàm trộn 64 bit cho demo chạy nhanh. Bản thật dùng SHA-256. */
export function mix(...values: bigint[]) {
  let h = 0x9e3779b97f4a7c15n;
  for (const value of values) {
    h = BigInt.asUintN(64, (h ^ value) * 0xbf58476d1ce4e5b9n);
    h ^= h >> 27n;
    h = BigInt.asUintN(64, h * 0x94d049bb133111ebn);
    h ^= h >> 31n;
  }
  return h;
}

export const randomSecret = () => BigInt(Math.floor(Math.random() * 2 ** 52)) + 2n;

/** Dấu vân tay tính từ khoá chung và số công khai của người gọi, đổi ra emoji. */
export function fingerprint(shared: bigint, callerPublic: bigint, count: number) {
  let rest = mix(shared, callerPublic);
  return Array.from({ length: count }, () => {
    const index = Number(rest % BigInt(EMOJI.length));
    rest /= BigInt(EMOJI.length);
    return EMOJI[index];
  }).join('');
}

export const commit = (publicValue: bigint) => mix(publicValue, 0xc0331n);

/**
 * Kẻ đứng giữa đã có khoá riêng với mỗi bên. Còn lại một việc: làm hai dãy emoji giống nhau.
 * Không có cam kết thì nó biết trước số của người gọi, nên cứ thử số của mình cho tới khi trùng.
 */
export function* grind(callerPublic: bigint, wanted: string, count: number, batch = 2000) {
  for (let tries = 1; ; tries++) {
    const secret = randomSecret();
    if (fingerprint(powMod(callerPublic, secret), callerPublic, count) === wanted) return { tries, secret };
    if (tries % batch === 0) yield tries;
  }
}
