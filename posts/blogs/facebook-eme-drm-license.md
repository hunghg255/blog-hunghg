---
title: 'Học từ Facebook #148: Video có DRM trên web, trình phát xin license qua EME ra sao'
description: 'Video có DRM trên web đi qua Encrypted Media Extensions: trình phát chọn key system, trình duyệt tạo một yêu cầu license mờ, trang gửi nó lên server license, nhận về license và đưa lại cho trình duyệt. Facebook có một provider Widevine trong trình phát oz-player, với hai cách gọi server (cookie hoặc access token), hai định dạng phản hồi và một chỗ đổi byte sang chuỗi dễ vỡ với license lớn. Bài này đọc provider đó, viết lại phần dựng request và đọc phản hồi, và chạy một vòng ClearKey thật trong trình duyệt để thấy từng bước.'
date: '2026-12-14T01:20'
series: facebook
seriesOrder: 148
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-eme-drm-license.png
tags: ['facebook', 'video', 'eme', 'drm', 'media']
---

Một video MP4 hay DASH được mã hoá theo chuẩn CENC không phát được nếu chỉ gắn vào `<video>`. Trình duyệt cần **khoá giải mã**, và khoá không bao giờ đi thẳng tới JavaScript của trang. Nó đi trong một **license**, gói bởi server license và chỉ thành phần giải mã của trình duyệt (CDM) mở được.

JavaScript đứng giữa và làm người đưa thư. Encrypted Media Extensions (EME) là bộ API cho việc đó: chọn key system, tạo phiên, nhận thông điệp yêu cầu từ CDM, gửi lên server, đưa phản hồi lại cho CDM. Mọi thứ đi qua tay trang là byte mờ.

Trình phát video của Facebook (oz-player) có một provider cho Widevine, `OzWidevineDrmProvider`. Bài này đọc nó, viết lại phần mà trang thật sự phải tự làm (dựng request, đọc phản hồi), và dùng ClearKey, key system duy nhất chạy được mà không cần server license thật, để demo một vòng đầy đủ.

> [!TIP]
> **Tóm tắt**
> - **Cấu hình**: key system `com.widevine.alpha`, session `temporary`, `persistentState` và `distinctiveIdentifier` là `"optional"`, robustness để trống. Có thể nạp chứng chỉ server từ base64.
> - **Hai cách gọi server license**: mặc định là URL nội bộ kèm `video_id`, body là base64 trần, gửi kèm cookie; nếu có URL riêng thì thêm `access_token` vào query, body là JSON `{request}`, không gửi cookie.
> - **Hai định dạng phản hồi**: JSON `{data: [{license} | {error}]}` hoặc base64 trần.
> - **Chỗ dễ vỡ**: đổi byte sang chuỗi bằng `String.fromCharCode.apply` trên cả mảng; mảng đủ lớn thì vượt giới hạn số đối số. Viết lại bằng vòng lặp theo khúc.
> - **Demo**: dò key system nào trình duyệt bạn có, rồi chạy ClearKey từ `generateRequest` tới `keystatuseschange`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/eme-license" title="Demo eme-license" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/eme-license" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/emeLicense.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/emeLicense.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

## Vòng EME tối thiểu

Trước khi xem mã Facebook, đây là các bước mà mọi trình phát DRM trên web đều làm:

1. `navigator.requestMediaKeySystemAccess(keySystem, configs)`: hỏi trình duyệt có key system đó với cấu hình đó không. Được thì nhận một `MediaKeySystemAccess`.
2. `access.createMediaKeys()` rồi `video.setMediaKeys(mediaKeys)`.
3. Khi gặp dữ liệu mã hoá, trình duyệt bắn sự kiện `encrypted` với `initData` (thường là hộp `pssh` trong MP4). Hoặc trình phát tự lấy `initData` từ manifest DASH.
4. `mediaKeys.createSession('temporary')` rồi `session.generateRequest(initDataType, initData)`.
5. Phiên bắn sự kiện `message`: đó là yêu cầu license do CDM tạo. Trang gửi nó lên server license.
6. Server trả license, trang gọi `session.update(license)`.
7. Phiên bắn `keystatuseschange`; khoá ở trạng thái `usable` thì video giải mã được.

Bước 1, 4 và 7 là chuẩn. Bước 5 và 6 là chỗ mỗi dịch vụ khác nhau: URL nào, gửi gì, nhận gì. Provider của Facebook chủ yếu là mã cho hai bước đó.

## Facebook làm thế nào?

### Cấu hình key system

Provider dùng key system `com.widevine.alpha` và scheme id `urn:uuid:edef8ba9-79d6-4ace-a3c8-27dcd51d21ed` để nhận ra phần `ContentProtection` của Widevine trong manifest DASH (chuỗi UUID đó là SystemID của Widevine, cũng nằm trong hộp `pssh`).

Cấu hình gửi cho `requestMediaKeySystemAccess`:

- `distinctiveIdentifier: "optional"` và `persistentState: "optional"`: không bắt buộc CDM có định danh riêng cho máy hay lưu trạng thái. Đòi `"required"` sẽ làm một số trình duyệt hoặc chế độ duyệt riêng tư từ chối.
- `sessionTypes: ["temporary"]`: license chỉ sống trong phiên, không lưu để xem offline.
- `robustness: ""` cho video và audio: không nêu mức bảo vệ. Chrome ghi một cảnh báo trong console khi robustness trống.

Nếu có chứng chỉ server (dạng base64), provider gọi `mediaKeys.setServerCertificate` để CDM mã hoá yêu cầu license bằng khoá công khai của server.

### Gửi yêu cầu license

Có hai nhánh:

- **Mặc định**: URL nội bộ dạng `/video/drm/getlicense?video_id=…`. Body là thông điệp từ CDM đổi sang base64, gửi **kèm cookie** để server biết ai đang xem.
- **URL tuỳ chỉnh có access token**: thêm `access_token` vào query, body là JSON `{"request": "<base64>"}`, và **không** gửi cookie. Nhánh này dành cho trang nhúng hoặc ứng dụng bên thứ ba không có cookie Facebook.

### Đọc phản hồi

Phản hồi được đọc thành chuỗi rồi thử hai định dạng: JSON có mảng `data` với một phần tử chứa `license` (hoặc `error`), hoặc cả phản hồi là base64 của license. Có `error` thì không gọi `update`.

### Đổi byte sang chuỗi

Để đổi thông điệp CDM sang base64, provider dựng chuỗi nhị phân bằng `String.fromCharCode.apply(null, bytes)`: truyền **cả mảng** làm đối số. Mỗi phần tử là một đối số; engine JavaScript có giới hạn số đối số (phụ thuộc kích thước stack). Thử trên Node 22: mảng 125.000 byte qua được, khoảng 130.000 byte thì ném `RangeError`. Thông điệp license Widevine thường chỉ vài KB nên mã chạy được, nhưng hàm base64 dùng chung cho dữ liệu lớn hơn sẽ vỡ.

Bộ mã có nhắc tới module tiện ích `oz-player/drm/OzDrmUtils` nhưng bản thân module đó không có trong gói mã, nên bài này chỉ dựa trên provider.

## Bên trong: vì sao trang không bao giờ thấy khoá

Thông điệp `message` mà CDM tạo đã được mã hoá cho server license (Widevine dùng chứng chỉ của server). License server trả về cũng được mã hoá cho CDM của đúng máy đó. Trang chỉ chuyển byte. Đó là lý do EME tách thành "CDM tạo, trang gửi": trang biết đường đi, CDM giữ bí mật.

ClearKey là ngoại lệ có chủ đích. Đặc tả EME định nghĩa ClearKey để thử nghiệm: thông điệp yêu cầu là JSON `{"kids": [...]}` đọc được, license là một bộ JSON Web Key chứa khoá **trần**. Không bảo vệ gì, nhưng đi qua đúng các bước API, nên rất hợp để học và để kiểm thử trình phát.

## Viết lại

::: spoiler `src/lib/emeLicense.ts`: cấu hình, dò key system, dựng request hai kiểu, đọc phản hồi hai kiểu, ClearKey

```ts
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
```

:::

## Đi qua code

- **`KEY_SYSTEMS`** liệt kê bốn key system thường gặp và SystemID của chúng trong hộp `pssh`: Widevine, PlayReady, FairPlay, và SystemID chung của W3C cho ClearKey.
- **`buildConfig`** dựng cấu hình gần giống provider gốc. Codec mặc định là H.264 baseline và AAC-LC; đổi theo nội dung thật.
- **`probeKeySystems`** hỏi lần lượt từng key system, trả cả cấu hình được chấp nhận (`getConfiguration()`, có thể khác cái đã xin) lẫn tên lỗi. Demo dùng nó để vẽ bảng.
- **`bytesToBase64`** đổi theo khúc `0x8000` byte, mỗi khúc dùng spread. Không bao giờ truyền cả mảng lớn làm đối số.
- **`buildLicenseRequest`** trả về mô tả request (URL, header, body, có gửi cookie không) thay vì tự gọi `fetch`, để kiểm thử được và để người dùng tự chọn `fetch` hay XHR. Có token: thêm `access_token`, body JSON, không `credentials`. Không token: body base64, `credentials: 'include'`.
- **`parseLicenseResponse`** thử JSON trước; đúng dạng `{data: [x]}` thì lấy `x.license` trừ khi có `x.error`; không phải JSON thì coi cả chuỗi là base64. Lỗi hay rỗng thì trả `null` để trình phát không gọi `update` với rác.
- **`clearKeyLicense`** là "server license" ClearKey thu nhỏ: đọc `kids` từ thông điệp yêu cầu, trả JWK cho các kid nó biết, bỏ qua kid lạ.
- **`keyIdsInitData`** dựng `initData` loại `keyids` khi không có hộp `pssh`, dùng trong demo.

## Tại sao không làm cách khác?

- **Dùng thư viện trình phát (Shaka Player, dash.js, hls.js).** Nên dùng. Chúng có sẵn bước EME, nhiều key system, gia hạn license. Phần trang vẫn phải tự cung cấp là đúng hai thứ bài này viết: request đi đâu, phản hồi đọc thế nào. Shaka gọi chúng là request filter và response filter.
- **Gửi license request bằng body nhị phân.** Nhiều server license nhận byte trần (`application/octet-stream`). Facebook chọn base64 trong chuỗi hoặc JSON, có lẽ để đi qua hạ tầng HTTP sẵn có. Đây là quyết định phía server; trình phát chỉ cần khớp.
- **Session `persistent-license`.** Cho phép lưu license để xem offline, nhưng cần `persistentState: "required"` và không phải trình duyệt nào cũng hỗ trợ. Facebook chỉ dùng session tạm.

## Edge case và cạm bẫy

- **`requestMediaKeySystemAccess` chỉ chạy trong ngữ cảnh an toàn** (HTTPS hoặc localhost). Trên HTTP, hàm không tồn tại.
- **Robustness trống** chạy được nhưng nhà cung cấp nội dung thường đòi mức cụ thể (ví dụ Widevine `SW_SECURE_CRYPTO` hay `HW_SECURE_ALL`). Đòi mức cao mà máy không có thì `requestMediaKeySystemAccess` từ chối; nên thử từ cao xuống thấp.
- **Key system cho FairPlay** trên Safari đời mới là `com.apple.fps`; Safari cũ dùng API tiền tố `WebKitMediaKeys` khác hẳn. FairPlay còn bắt buộc chứng chỉ server.
- **`initData` không có hộp `pssh` của key system đang dùng.** CDM không tạo được yêu cầu. Kiểm tra SystemID trong `pssh` khớp với `KEY_SYSTEMS` trước khi gọi `generateRequest`.
- **Khoá hết hạn hoặc bị thu hồi.** Theo dõi `keystatuseschange`: trạng thái `expired`, `output-restricted` (màn hình ngoài không đạt HDCP) hay `internal-error` cần thông báo khác nhau cho người dùng.
- **Không đóng phiên.** Mỗi `MediaKeySession` giữ tài nguyên CDM. Gọi `session.close()` khi đổi video; demo đóng phiên khi xong hoặc khi đợi quá 3 giây.
- **Access token trong query.** Token nằm trong URL có thể lọt vào log máy chủ trung gian. Bản gốc chọn vậy để không phải gửi cookie; nếu server cho phép, header `Authorization` an toàn hơn.

## Dùng trong dự án

```ts
const access = await navigator.requestMediaKeySystemAccess('com.widevine.alpha', buildConfig());
const mediaKeys = await access.createMediaKeys();
await video.setMediaKeys(mediaKeys);

video.addEventListener('encrypted', async (e) => {
  const session = mediaKeys.createSession('temporary');
  session.addEventListener('message', async (m) => {
    const req = buildLicenseRequest(m.message, { url: '/api/drm/license?video=42', accessToken: token });
    const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, credentials: req.credentials });
    const license = parseLicenseResponse(new Uint8Array(await res.arrayBuffer()));
    if (license) await session.update(license);
  });
  await session.generateRequest(e.initDataType, e.initData!);
});
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { base64ToBytes, bytesToBase64, buildLicenseRequest, clearKeyLicense, parseLicenseResponse } from './emeLicense';

const enc = (s: string) => new TextEncoder().encode(s);

test('hai kiểu request', () => {
  const msg = new Uint8Array([1, 2, 3, 250]);
  expect(buildLicenseRequest(msg, { url: '/lic' })).toMatchObject({ body: 'AQID+g==', credentials: 'include' });
  const t = buildLicenseRequest(msg, { url: '/lic', accessToken: 'T' });
  expect(t.url).toBe('/lic?access_token=T');
  expect(JSON.parse(t.body)).toEqual({ request: 'AQID+g==' });
  expect(t.credentials).toBeUndefined();
});

test('hai kiểu phản hồi, lỗi thì null', () => {
  expect(parseLicenseResponse(enc('{"data":[{"license":"AQID"}]}'))).toEqual(new Uint8Array([1, 2, 3]));
  expect(parseLicenseResponse(enc('AQID'))).toEqual(new Uint8Array([1, 2, 3]));
  expect(parseLicenseResponse(enc('{"data":[{"error":{"code":1}}]}'))).toBeNull();
});

test('base64 cho mảng lớn không vỡ', () => {
  const big = new Uint8Array(300_000).map((_, i) => i % 256);
  expect(base64ToBytes(bytesToBase64(big))).toEqual(big);
});

test('ClearKey bỏ kid lạ', () => {
  const out = JSON.parse(new TextDecoder().decode(clearKeyLicense(enc('{"kids":["a","b"]}'), { a: 'KEY' })));
  expect(out.keys).toEqual([{ kty: 'oct', kid: 'a', k: 'KEY' }]);
});
```

:::

## So với thư viện và chuẩn web

- **Encrypted Media Extensions** là khuyến nghị W3C; ClearKey là key system bắt buộc theo đặc tả, nên có trên mọi trình duyệt hỗ trợ EME (trừ khi bị tắt).
- **Shaka Player** cấu hình server license theo key system và cho chèn bộ lọc request và response, đúng chỗ của `buildLicenseRequest` và `parseLicenseResponse`.
- **dash.js** có cấu hình `protData` theo key system với URL server và header.
- Trong series: [#92](/blogs/facebook-webm-ebml-cues) (đọc cấu trúc WebM), [#95](/blogs/facebook-sourcebuffer-video-sync) (append vào SourceBuffer), [#59](/blogs/facebook-abr-playback-confidence) (chọn bitrate).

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
- **#148 Xin license DRM qua EME** (bài này)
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
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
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




