/**
 * Tách n = p · q với n cỡ 62 bit, việc mọi app Telegram phải làm khi bắt tay lần đầu với server.
 * Thuật toán: rho của Pollard, tìm chu trình kiểu Brent, gộp gcd. Viết lại từ đầu theo các bản trong
 * TDLib, Web A và Web K.
 */
const abs = (x: bigint) => (x < 0n ? -x : x);

function gcd(a: bigint, b: bigint) {
  while (b) [a, b] = [b, a % b];
  return a;
}

export interface Result {
  factor: bigint;
  /** số lần đi một bước x → x² + c */
  steps: number;
  gcds: number;
}

/** Chia thử. Với n 62 bit có thể cần tới cả tỉ phép chia, nên có giới hạn. */
export function trialDivision(n: bigint, limit: number): Result | undefined {
  let steps = 0;
  for (let d = 3n; d * d <= n; d += 2n) {
    if (n % d === 0n) return { factor: d, steps, gcds: 0 };
    if (++steps >= limit) return undefined;
  }
  return undefined;
}

/** Rho bản sách giáo khoa: rùa đi một, thỏ đi hai, mỗi bước một lần gcd. */
export function simpleRho(n: bigint, c = 1n): Result {
  const next = (x: bigint) => (x * x + c) % n;
  let slow = 2n;
  let fast = 2n;
  let steps = 0;
  let gcds = 0;
  for (;;) {
    slow = next(slow);
    fast = next(next(fast));
    steps += 3;
    gcds++;
    const g = gcd(abs(slow - fast), n);
    if (g === n) return simpleRho(n, c + 1n);
    if (g > 1n) return { factor: g, steps, gcds };
  }
}

const BATCH = 128;

/** Brent: chỉ một con chạy, và nhân dồn 128 hiệu lại rồi mới gcd một lần. */
export function brentRho(n: bigint, c = 1n): Result {
  const next = (x: bigint) => (x * x + c) % n;
  let y = 2n;
  let steps = 0;
  let gcds = 0;
  for (let range = 1; ; range *= 2) {
    const x = y; // mốc đứng yên, mỗi vòng xa gấp đôi
    for (let i = 0; i < range; i++) y = next(y);
    steps += range;
    for (let done = 0; done < range; done += BATCH) {
      const saved = y;
      const count = Math.min(BATCH, range - done);
      let product = 1n;
      for (let i = 0; i < count; i++) {
        y = next(y);
        product = (product * abs(x - y)) % n;
      }
      steps += count;
      gcds++;
      let g = gcd(product, n);
      if (g === 1n) continue;
      if (g === n) {
        // cả p lẫn q cùng lộ trong một lô (hoặc tích về 0): đi lại lô đó từng bước
        y = saved;
        do {
          y = next(y);
          steps++;
          gcds++;
          g = gcd(abs(x - y), n);
        } while (g === 1n);
        if (g === n) return brentRho(n, c + 1n);
      }
      return { factor: g, steps, gcds };
    }
  }
}
