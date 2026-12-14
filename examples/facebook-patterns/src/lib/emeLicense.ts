/**
 * Encrypted Media Extensions: cấu hình key system, gửi yêu cầu license và đọc
 * phản hồi theo hai định dạng server. Ý tưởng từ OzWidevineDrmProvider của
 * Facebook (oz-player); đây là bản viết lại, không phải mã của Meta.
 * Bản demo dùng ClearKey vì đó là key system duy nhất chạy được không cần
 * server license thật.
 */

export interface KeySystemInfo {
  id: string;
  name: string;
  /** SystemID trong hộp pssh của file MP4 mã hoá CENC. */
  psshSystemId: string;
}

export const KEY_SYSTEMS: KeySystemInfo[] = [
  { id: 'com.widevine.alpha', name: 'Widevine', psshSystemId: 'edef8ba9-79d6-4ace-a3c8-27dcd51d21ed' },
  { id: 'com.microsoft.playready', name: 'PlayReady', psshSystemId: '9a04f079-9840-4286-ab92-e65be0885f95' },
  { id: 'com.apple.fps', name: 'FairPlay', psshSystemId: '94ce86fb-07ff-4f43-adb8-93d2fa968ca2' },
  { id: 'org.w3.clearkey', name: 'ClearKey', psshSystemId: '1077efec-c0b2-4d02-ace3-3c1e52e2fb4b' },
];

export interface ConfigOptions {
  videoCodec?: string;
  audioCodec?: string;
  /** '' nghĩa là không nêu; Chrome sẽ cảnh báo trong console. */
  videoRobustness?: string;
  audioRobustness?: string;
  sessionTypes?: MediaKeySessionType[];
  initDataTypes?: string[];
  persistentState?: MediaKeysRequirement;
  distinctiveIdentifier?: MediaKeysRequirement;
}

/** Cấu hình gần giống provider gốc: session tạm, hai cờ "optional". */
export function buildConfig(o: ConfigOptions = {}): MediaKeySystemConfiguration[] {
  const videoCodec = o.videoCodec ?? 'video/mp4; codecs="avc1.42E01E"';
  const audioCodec = o.audioCodec ?? 'audio/mp4; codecs="mp4a.40.2"';
  return [
    {
      initDataTypes: o.initDataTypes ?? ['cenc', 'keyids'],
      videoCapabilities: [{ contentType: videoCodec, robustness: o.videoRobustness ?? '' }],
      audioCapabilities: [{ contentType: audioCodec, robustness: o.audioRobustness ?? '' }],
      sessionTypes: o.sessionTypes ?? ['temporary'],
      persistentState: o.persistentState ?? 'optional',
      distinctiveIdentifier: o.distinctiveIdentifier ?? 'optional',
    },
  ];
}

export interface ProbeResult {
  keySystem: string;
  supported: boolean;
  /** Cấu hình trình duyệt thật sự chấp nhận (có thể khác cái ta xin). */
  accepted?: MediaKeySystemConfiguration;
  error?: string;
}

/** Hỏi lần lượt từng key system. Trả về cả lỗi để hiện cho người đọc. */
export async function probeKeySystems(
  request: (ks: string, cfg: MediaKeySystemConfiguration[]) => Promise<{ getConfiguration(): MediaKeySystemConfiguration }>,
  systems: string[],
  cfg: MediaKeySystemConfiguration[],
): Promise<ProbeResult[]> {
  const out: ProbeResult[] = [];
  for (const ks of systems) {
    try {
      const access = await request(ks, cfg);
      out.push({ keySystem: ks, supported: true, accepted: access.getConfiguration() });
    } catch (e) {
      out.push({ keySystem: ks, supported: false, error: (e as Error).name || String(e) });
    }
  }
  return out;
}

/* ---------- base64 ---------- */

export function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  // Từng khúc nhỏ: String.fromCharCode.apply với mảng quá lớn có thể vượt giới hạn số đối số.
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/* ---------- Yêu cầu và phản hồi license ---------- */

export interface LicenseRequestInfo {
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  body: string;
  credentials?: RequestCredentials;
}

/**
 * Hai chế độ như provider gốc:
 * - có access token: body JSON {request: base64}, không gửi cookie;
 * - không token: body là base64 trần, gửi kèm cookie.
 */
export function buildLicenseRequest(message: ArrayBuffer | Uint8Array, o: { url: string; accessToken?: string }): LicenseRequestInfo {
  const b64 = bytesToBase64(message instanceof Uint8Array ? message : new Uint8Array(message));
  if (o.accessToken) {
    const u = new URL(o.url, 'https://example.invalid');
    u.searchParams.set('access_token', o.accessToken);
    const url = o.url.startsWith('http') ? u.toString() : u.pathname + u.search;
    return { url, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: b64 }) };
  }
  return { url: o.url, method: 'POST', headers: { 'Content-Type': 'application/text' }, body: b64, credentials: 'include' };
}

/**
 * Phản hồi có thể là JSON {data:[{license}|{error}]} hoặc base64 trần.
 * Trả về byte license, hoặc null nếu server báo lỗi hay trả rỗng.
 */
export function parseLicenseResponse(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const text = new TextDecoder().decode(bytes);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  let license: string | undefined;
  const data = (json as { data?: unknown[] } | undefined)?.data;
  if (Array.isArray(data) && data.length === 1) {
    const item = data[0] as { license?: string; error?: unknown };
    if (item.error == null) license = item.license;
  } else {
    license = text;
  }
  if (!license) return null;
  try {
    return base64ToBytes(license.trim());
  } catch {
    return null;
  }
}

/* ---------- ClearKey: license là JSON Web Key ---------- */

export interface ClearKeyRequest {
  kids: string[];
  type?: string;
}

/** Thông điệp ClearKey gửi đi là JSON {kids:[base64url]}; license là bộ JWK. */
export function clearKeyLicense(requestMessage: ArrayBuffer | Uint8Array, keys: Record<string, string>): Uint8Array<ArrayBuffer> {
  const req = JSON.parse(new TextDecoder().decode(requestMessage)) as ClearKeyRequest;
  const out = {
    keys: req.kids.filter((kid) => kid in keys).map((kid) => ({ kty: 'oct', kid, k: keys[kid] })),
    type: req.type ?? 'temporary',
  };
  return new TextEncoder().encode(JSON.stringify(out));
}

/** initData kiểu 'keyids' cho generateRequest, khi không có hộp pssh. */
export function keyIdsInitData(kids: string[]): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify({ kids }));
}
