/**
 * Đăng nhập bằng mật khẩu mà mật khẩu không rời máy: giao thức SRP. Theo cách Telegram dùng cho mật khẩu
 * hai lớp (Web A: lib/gramjs/Password.ts). Viết lại từ đầu bằng BigInt và WebCrypto, để học, không phải để dùng thật.
 */
/** Số nguyên tố 2048 bit của nhóm 14, RFC 3526. */
export const P = BigInt(
  '0xFFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
    'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
    'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
    '83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
    'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
    '15728E5A8AACAA68FFFFFFFFFFFFFFFF',
);
export const G = 2n;
const SIZE = 256;

export function modPow(base: bigint, exponent: bigint, modulus: bigint) {
  let result = 1n;
  let factor = base % modulus;
  for (let rest = exponent; rest > 0n; rest >>= 1n) {
    if (rest & 1n) result = (result * factor) % modulus;
    factor = (factor * factor) % modulus;
  }
  return result;
}

export function toBytes(value: bigint, size = SIZE) {
  const hex = value.toString(16).padStart(size * 2, '0');
  return Uint8Array.from({ length: size }, (_, i) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}
export const fromBytes = (bytes: Uint8Array) =>
  BigInt(`0x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`);

export async function hash(...parts: Uint8Array[]) {
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return new Uint8Array(await crypto.subtle.digest('SHA-256', joined));
}

const random = () => fromBytes(crypto.getRandomValues(new Uint8Array(32)));
const multiplier = async () => fromBytes(await hash(toBytes(P), toBytes(G)));

/** Mật khẩu -> số x. Cố tình chậm, để ai lấy được verifier cũng đoán rất chậm. */
async function secretExponent(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt, iterations }, key, 512);
  return fromBytes(await hash(salt, new Uint8Array(bits), salt));
}

/** Thứ duy nhất server giữ: g^x. Không suy ngược ra x, và cũng không dùng nó để đăng nhập được. */
export async function createVerifier(password: string, iterations = 100_000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt, iterations, verifier: modPow(G, await secretExponent(password, salt, iterations), P) };
}
export type Account = Awaited<ReturnType<typeof createVerifier>>;

const proof = (A: bigint, B: bigint, K: Uint8Array) => hash(toBytes(A), toBytes(B), K);
const isSafe = (value: bigint) => value > 1n && value < P - 1n;
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.reduce((d, x, i) => d | (x ^ b[i]), 0) === 0;

/** Phía server: gửi B, rồi kiểm bằng chứng M1. */
export async function startServer({ verifier }: Account) {
  const k = await multiplier();
  const b = random();
  const B = (k * verifier + modPow(G, b, P)) % P;
  return {
    B,
    async check(A: bigint, M1: Uint8Array) {
      if (!isSafe(A % P)) return false; // A = 0 hoặc bội của P thì khoá chung là 0, ai cũng vào được
      const u = fromBytes(await hash(toBytes(A), toBytes(B)));
      const shared = modPow(A * modPow(verifier, u, P), b, P);
      return sameBytes(M1, await proof(A, B, await hash(toBytes(shared))));
    },
  };
}

/** Phía client: có mật khẩu, nhận salt và B, trả A cùng bằng chứng. Mật khẩu không nằm trong kết quả. */
export async function answerChallenge(password: string, { salt, iterations }: Omit<Account, 'verifier'>, B: bigint) {
  if (!isSafe(B % P)) throw new Error('Server gửi B không an toàn');
  const x = await secretExponent(password, salt as Uint8Array<ArrayBuffer>, iterations);
  const k = await multiplier();
  const a = random();
  const A = modPow(G, a, P);
  const u = fromBytes(await hash(toBytes(A), toBytes(B)));
  const base = (((B - k * modPow(G, x, P)) % P) + P) % P;
  const shared = modPow(base, a + u * x, P);
  return { A, M1: await proof(A, B, await hash(toBytes(shared))) };
}
