---
title: 'Học từ Telegram #91: Kính lỏng chỉ trong một shader bốn mươi dòng'
description: 'Hiệu ứng liquid glass không phải làm mờ. Nó là khúc xạ: mép kính cong bẻ ánh sáng, giữa kính thì phẳng. Telegram Android viết nó trong 46 dòng. Viết lại bằng WebGL 1 để dùng trên web.'
date: '2027-01-02T01:23'
series: telegram
seriesOrder: 91
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-liquid-glass.png
tags: ['telegram', 'webgl', 'graphics', 'shader', 'css']
---

Từ khi iOS 26 ra mắt, ai cũng muốn nút bấm trông như giọt nước. Phần lớn bản bắt chước trên web dùng `backdrop-filter: blur(20px)` cộng viền trắng. Trông như kính mờ phòng tắm.

Kính lỏng khác ở một điểm: bạn **nhìn xuyên qua được**, và thứ phía sau bị **bẻ cong ở mép**. Đó là khúc xạ, và nó có công thức từ thế kỷ 17.

> [!TIP]
> **Tóm tắt**
> - Hàm khoảng cách cho biết mỗi điểm cách mép bao xa. Một hàm lo được mọi hình chữ nhật bo góc.
> - Coi mép kính là một phần tư vòng tròn. Từ khoảng cách suy ra độ nghiêng của mặt kính tại đó.
> - Hàm `refract` có sẵn trong GLSL tính hướng tia sáng. Lấy màu nền ở chỗ tia chạm tới.
> - Giữa kính, mặt phẳng nên không bẻ gì. Chỉ viền tốn công.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-liquid-glass" title="Demo tg-liquid-glass" loading="lazy" style="height: 600px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-liquid-glass" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgLiquidGlass.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgLiquidGlass.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Kéo tấm kính qua các dòng chữ và ô lưới. Đưa **Chiết suất** về 1 để thấy nó biến mất.

## Telegram làm thế nào?

Toàn bộ nằm trong [một file AGSL 46 dòng](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/res/raw/liquid_glass_shader.agsl#L1-L46). AGSL là ngôn ngữ shader của Android, gần như GLSL. [LiquidGlassEffect](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/blur3/LiquidGlassEffect.java#L30-L35) gắn nó vào một lớp giao diện bằng `RuntimeShader`, nên chỉ chạy từ Android 13.

Bước một, khoảng cách có dấu tới mép, âm là ở trong:

```glsl
half2 q = abs(p) - size + r.x;
return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r.x;
```

Bước hai, độ nghiêng của mặt kính. `thickness` là bề rộng phần cong:

```glsl
half n_cos = max(thickness + sd, 0.0) / thickness;
half n_sin = sqrt(1.0 - n_cos2);
half3 normal = normalize(half3((sdX - sdRaw) * n_cos, (sdY - sdRaw) * n_cos, n_sin));
```

Ngay tại mép, `n_cos = 1`: pháp tuyến nằm ngang, mặt kính dựng đứng. Vào sâu quá `thickness`, `n_cos = 0`: pháp tuyến hướng thẳng lên, mặt kính phẳng. Hướng "ra ngoài" lấy bằng cách đo lại khoảng cách ở điểm kế bên.

Bước ba, bẻ tia sáng rồi lấy màu:

```glsl
half3 refract_vec = refract(half3(0.0, 0.0, -1.0), normal, 1.0 / refract_index);
half h = sd < -thickness ? thickness : sqrt(sd * (-2.0 * thickness - sd));
half refract_length = (h + 8.0 * thickness) / -refract_vec.z;
uv += refract_vec.xy * refract_length * refract_intensity;
```

`h` là bề dày kính tại điểm đó. Số `8.0 * thickness` là khoảng cách từ kính xuống nền. Nó không có lý do vật lý nào, chỉ là nhìn đẹp: kính lơ lửng càng cao thì bẻ càng mạnh.

Dòng cuối của file kẹp toạ độ lại trong khung hình, kèm một comment cho thấy họ đã vấp: với nút nhỏ, tia từ mép bên này lấy màu vượt qua cả mép bên kia.

## Cơ chế bên dưới

```mermaid
flowchart TD
  A["Điểm ảnh"] --> B["Cách mép bao xa?"]
  B -->|"ở ngoài"| C["Giữ màu nền"]
  B -->|"sâu hơn bề rộng mép"| D["Mặt phẳng, không bẻ"]
  B -->|"trong vùng mép"| E["Tính pháp tuyến"]
  E --> F["refract()"]
  F --> G["Lấy màu nền ở chỗ tia chạm"]
```

Mọi việc là vài phép cộng nhân và **một** lần đọc ảnh cho mỗi điểm. Làm mờ bán kính 20 thì phải đọc hàng chục lần, kể cả khi tách ngang dọc. Vậy nên phần khúc xạ rẻ hơn phần mờ mà nó hay đi cùng.

## Viết lại

Phần shader:

```ts title=src/lib/tgLiquidGlass.ts
export const FRAGMENT = `precision highp float;
```

Và hàm tính cùng độ lệch đó bằng JavaScript, để test:

```ts title=src/lib/tgLiquidGlass.ts
/** Cùng phép tính với shader, cho một điểm: ảnh bị dời bao nhiêu khi điểm đó cách mép `depth`. */
export function shiftAt(depth: number, { thickness, index, strength }: Pick<Glass, 'thickness' | 'index' | 'strength'>) {
  const slope = Math.max(thickness - depth, 0) / thickness;
  const incoming = Math.asin(slope);
  const bent = incoming - Math.asin(slope / index); // góc lệch so với phương thẳng đứng
  const height = depth > thickness ? thickness : Math.sqrt(depth * (2 * thickness - depth));
  return Math.tan(bent) * (height + 8 * thickness) * strength;
}
```

::: spoiler Xem toàn bộ src/lib/tgLiquidGlass.ts

```ts title=src/lib/tgLiquidGlass.ts
/**
 * Tấm kính bẻ cong ảnh phía sau bằng một shader: hàm khoảng cách cho viền, định luật khúc xạ cho phần bẻ.
 * Theo ý tưởng liquid_glass_shader.agsl của Telegram Android. Viết lại từ đầu cho WebGL 1.
 */
export interface Glass {
  /** tâm và nửa kích thước, tính bằng điểm ảnh của canvas, gốc ở góc trên trái */
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
  radius: number;
  /** bề rộng phần viền cong */
  thickness: number;
  /** chiết suất: 1 là không khí, 1,5 là thuỷ tinh */
  index: number;
  /** nhân thêm vào độ lệch */
  strength: number;
}

const VERTEX = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

export const FRAGMENT = `precision highp float;
uniform sampler2D image;
uniform vec2 canvas;
uniform vec2 center;
uniform vec2 size;
uniform float radius;
uniform float thickness;
uniform float index;
uniform float strength;

// âm ở trong, dương ở ngoài, 0 đúng ở mép
float edge(vec2 p) {
  vec2 q = abs(p) - size + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, canvas.y - gl_FragCoord.y);
  vec2 p = at - center;
  float d = edge(p);
  vec2 from = at;
  if (d < 0.0) {
    // mặt kính cong như một phần tư vòng tròn: dựng đứng ở mép, phẳng dần khi vào trong
    float slope = max(thickness + d, 0.0) / thickness;
    vec2 outward = vec2(edge(p + vec2(1.0, 0.0)) - d, edge(p + vec2(0.0, 1.0)) - d);
    vec3 normal = normalize(vec3(outward * slope, sqrt(1.0 - slope * slope)));
    vec3 ray = refract(vec3(0.0, 0.0, -1.0), normal, 1.0 / index);
    float height = d < -thickness ? thickness : sqrt(d * (-2.0 * thickness - d));
    from += ray.xy * (height + 8.0 * thickness) / -ray.z * strength;
    from = clamp(from, center - size + 0.5, center + size - 0.5);
  }
  vec3 color = texture2D(image, from / canvas).rgb;
  float inside = clamp(0.5 - d, 0.0, 1.0);
  // viền sáng mảnh và một lớp trắng rất mỏng
  float rim = smoothstep(2.0, 0.0, abs(d + 1.0)) * 0.35;
  gl_FragColor = vec4(mix(color, vec3(1.0), inside * (0.06 + rim)), 1.0);
}`;

export function createGlass(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { antialias: false });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'p');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'không link được shader');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // một tam giác phủ kín
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);

  return {
    /** Ảnh nền. Chỉ gọi khi nền đổi. */
    setImage(image: TexImageSource) {
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
      for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    },
    draw(glass: Glass) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at('canvas'), canvas.width, canvas.height);
      gl.uniform2f(at('center'), glass.x, glass.y);
      gl.uniform2f(at('size'), glass.halfWidth, glass.halfHeight);
      gl.uniform1f(at('radius'), Math.min(glass.radius, glass.halfWidth, glass.halfHeight));
      gl.uniform1f(at('thickness'), glass.thickness);
      gl.uniform1f(at('index'), glass.index);
      gl.uniform1f(at('strength'), glass.strength);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/** Cùng phép tính với shader, cho một điểm: ảnh bị dời bao nhiêu khi điểm đó cách mép `depth`. */
export function shiftAt(depth: number, { thickness, index, strength }: Pick<Glass, 'thickness' | 'index' | 'strength'>) {
  const slope = Math.max(thickness - depth, 0) / thickness;
  const incoming = Math.asin(slope);
  const bent = incoming - Math.asin(slope / index); // góc lệch so với phương thẳng đứng
  const height = depth > thickness ? thickness : Math.sqrt(depth * (2 * thickness - depth));
  return Math.tan(bent) * (height + 8 * thickness) * strength;
}
```

:::

## Đi qua code

- **Một tam giác thay cho hai.** Ba đỉnh `(-1,-1) (3,-1) (-1,3)` phủ kín màn hình, và không có đường chéo nơi GPU phải tô hai lần.
- **Lật trục y.** `gl_FragCoord` đếm từ dưới lên, còn mọi thứ khác trên web đếm từ trên xuống. Lật một lần ở đầu shader rồi quên nó đi.
- **Khử răng cưa bằng khoảng cách.** `clamp(0.5 - d, 0.0, 1.0)` cho viền mềm rộng đúng một điểm ảnh mà không cần `antialias`.
- **`setImage` tách khỏi `draw`.** Kéo kính thì chỉ gửi lên vài con số. Ảnh nền đã nằm sẵn trên GPU.

**Khác bản gốc:** bốn góc dùng chung một bán kính, viền sáng do tôi thêm, và không có phần làm mờ đi kèm. Ở Telegram, ảnh vào shader là nền đã được xử lý mờ nhẹ từ trước.

## Edge case và cạm bẫy

- **WebGL không thấy được trang.** Shader chỉ bẻ cong một bức ảnh bạn đưa cho. Nền là ảnh, video hay canvas thì được. Nền là DOM thì **không có cách nào** lấy ra thành ảnh. Đây là giới hạn lớn nhất, và là lý do app gốc làm được mà web thì khó.
- **Bẻ quá tay.** Kéo **Độ bẻ** lên hết cỡ: tia ở sát mép phóng qua cả tấm kính, hai điểm cạnh nhau lấy màu ở hai nơi rất xa, và viền vỡ thành hạt. Kính càng nhỏ thì số này càng phải thấp.
- **Chữ trên kính** phải đọc được trên mọi nền. Thêm một lớp phủ nhẹ, và kiểm độ tương phản với nền xấu nhất, không phải nền đẹp nhất.
- **Người dùng bật "giảm độ trong suốt"** (`prefers-reduced-transparency`) thì trả lại nền đặc.
- **Mất ngữ cảnh WebGL.** Trang có nhiều canvas, hoặc máy ngủ dậy, thì `webglcontextlost` có thể tới. Vẽ lại từ đầu khi đó.

## Dùng trong dự án

Hợp với thứ vốn đã nằm trên canvas: trình phát video, bản đồ, trình sửa ảnh, trang giới thiệu. Với nút bấm thường trên nền DOM, `backdrop-filter: blur() saturate()` cộng một viền sáng là câu trả lời trung thực hơn.

Chrome cho dùng bộ lọc SVG trong `backdrop-filter: url(#lens)`, và `feDisplacementMap` bẻ cong được DOM thật. Safari và Firefox chưa nhận. Nếu dùng, để bản mờ thường làm nền rồi nâng cấp dần.

## Kiểm thử

Khó so ảnh, nhưng vật lý thì kiểm được: giữa kính không lệch, càng gần mép càng lệch, chiết suất 1 thì như không có.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgLiquidGlass.test.ts
import { expect, it } from 'vitest';
import { shiftAt } from './tgLiquidGlass';

const glass = { thickness: 20, index: 1.5, strength: 1 };

it('giữa tấm kính không bẻ gì, càng gần mép càng bẻ mạnh', () => {
  expect(shiftAt(20, glass)).toBe(0);
  expect(shiftAt(50, glass)).toBe(0);
  const shifts = [15, 10, 5, 1].map((depth) => shiftAt(depth, glass));
  for (let i = 1; i < shifts.length; i++) expect(shifts[i - 1]).toBeLessThan(shifts[i]);
});

it('chiết suất bằng 1 thì như không có kính', () => {
  expect(Math.abs(shiftAt(3, { ...glass, index: 1 }))).toBeLessThan(1e-9);
});
```

:::

## So với thư viện và chuẩn web

- **Three.js `MeshPhysicalMaterial`** với `transmission` cho kính thật hơn nhiều, kèm vài trăm KB và một lượt vẽ thêm cả cảnh.
- **[Bài 69](/blogs/telegram-fast-blur)** lo phần làm mờ đi cùng, và **[bài 58](/blogs/telegram-spoiler-particles)** là một shader khác của Telegram.

## Nguồn

Đọc từ [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
- [#83 Đóng băng props của hộp thoại đang đóng](/blogs/telegram-frozen-props)
- [#84 Đo trước rồi ghi vào đúng một vùng nhớ](/blogs/telegram-exact-write)
- [#85 Tìm link bắt đầu từ dấu chấm](/blogs/telegram-link-scan)
- [#86 Danh sách sống không truy vấn lại](/blogs/telegram-live-view)

*Phần 14: mạng*

- [#87 Đua kết nối nhưng biết chờ đường tốt hơn](/blogs/telegram-connection-race)
- [#88 Nhịp tim co giãn theo độ trễ](/blogs/telegram-heartbeat)
- [#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn](/blogs/telegram-prefix-commit)
- [#90 Nhớ những mẩu đã mở được file](/blogs/telegram-startup-parts)

*Phần 15: đồ hoạ và tương tác*

- **#91 Kính lỏng trong một shader** (bài này)
- [#92 Nhận ra hình vẽ tay không cần máy học](/blogs/telegram-unistroke)
- [#93 Làm rõ ảnh tối theo 16 ô](/blogs/telegram-clahe)
- [#94 Trích dẫn bám chỗ cũ khi tin bị sửa](/blogs/telegram-quote-anchor)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
