---
title: 'Học từ Telegram #59: Tin nhắn tan thành bụi mà không cần bộ đệm hạt nào'
description: 'Xoá tin trên Telegram Android, tin vỡ ra thành hàng vạn hạt mang đúng màu của nó. Viết lại cho web, vị trí mỗi hạt là một công thức theo thời gian nên không phải lưu gì cả.'
date: '2027-01-01T09:08'
series: telegram
seriesOrder: 59
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-dust.png
tags: ['telegram', 'webgl', 'animation', 'canvas', 'effects']
---

Xoá một tin trên Telegram điện thoại, tin đó tan thành bụi và bay đi. Mỗi hạt bụi mang đúng màu của mẩu tin nó tách ra, nên khoảnh khắc đầu bạn vẫn đọc được chữ đang rã. Trong code Android, class tên thẳng là `ThanosEffect`.

Bài trước để GPU nhớ trạng thái từng hạt. Bài này cho thấy một con đường khác: nếu chuyển động đủ đơn giản để **viết thành công thức**, thì không cần nhớ gì cả. Không bộ đệm đỉnh, không dữ liệu hạt. Gọi GPU vẽ vài nghìn tới 60.000 điểm, và mỗi điểm tự suy ra mình là ai từ số thứ tự.

> [!TIP]
> **Tóm tắt**
> - Chụp phần tử thành một ảnh, đưa lên GPU làm texture.
> - Chia ảnh thành lưới, mỗi ô là một hạt. Hạt vẽ đúng mẩu ảnh của ô mình.
> - Vị trí = ô ban đầu + quãng đường theo thời gian. Ma sát và gió đều tích phân được, nên tính thẳng ra.
> - Cột bên trái tan trước, bên phải tan sau: chỉ cần trừ bớt thời gian theo toạ độ ngang.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-dust" title="Demo tg-dust" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-dust" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgDust.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgDust.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm vào một tin để xoá, hoặc **Xoá hết**. Số hạt hiện bên dưới; tin to thì hạt to hơn để tổng không vượt quá khoảng 60.000. Khung chat khép lại sau khi bụi bay được một lúc.

## Telegram làm thế nào?

### Android: lưới hạt và transform feedback

[thanos_vertex.glsl](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/res/raw/thanos_vertex.glsl#L54-L63) dựng lưới từ số thứ tự đỉnh:

```glsl
uv = vec2(
    mod(id, gridSize.x),
    floor(id / gridSize.x)
) / gridSize.xy;
```

Mỗi hạt lấy một hướng ngẫu nhiên và một tốc độ ngẫu nhiên. Rồi [mỗi khung cộng dồn](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/res/raw/thanos_vertex.glsl#L65-L69): vị trí, vận tốc, lực kéo lên. Dòng tạo nên vẻ "tan từ trái sang" là:

```glsl
float particleFraction = max(0.0, min(0.2, .1 + time - uv.x * uvOffset)) / 0.2;
```

`uv.x` càng lớn thì hạt càng bắt đầu muộn.

[Fragment shader](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/res/raw/thanos_fragment.glsl#L13-L18) chỉ có một dòng đáng kể: lấy màu từ ảnh chụp, đúng chỗ của ô, nhân với độ mờ.

### Máy yếu thì ít hạt

[calcParticlesGrid](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/ThanosEffect.java#L1110-L1131) chia ba mức: 120.000, 60.000 hoặc 30.000 hạt theo hạng máy.

### Ảnh chụp không đơn giản

Phần dài nhất của file không phải shader mà là [vẽ các tin ra bitmap](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/ThanosEffect.java#L869-L905): tin theo nhóm, giờ gửi, tên người gửi, chú thích, phản ứng, mỗi thứ một lớp. Ai từng thử "chụp một phần tử DOM" sẽ đồng cảm.

### iOS đi xa hơn hẳn

Bản iOS có cả [DustFluidSimulation.swift](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/TelegramUI/Components/DustEffect/Sources/DustFluidSimulation.swift#L4-L9): một mô phỏng chất lỏng hai chiều trên GPU làm "không khí", để bụi trôi theo dòng mềm và không đều, thay vì bay thẳng.

## Cơ chế bên dưới: công thức thay cho trạng thái

Cộng dồn từng khung cần nhớ khung trước. Nhưng với ma sát tỉ lệ vận tốc, quãng đường đi được có công thức sẵn:

```
quãng đường(t) = v₀ × (1 − e^(−k·t)) / k
```

Gió đều là `a·t²`. Cộng hai cái lại là có vị trí tại **bất kỳ** thời điểm nào. Lợi ích:

- Không có bộ đệm nào để tạo, đổi vai hay dọn.
- Rớt khung không làm lệch chuyển động.
- Tua được: đưa `t` lùi lại thì tin tự ghép lại.

Cái mất: hạt không phản ứng với nhau hay với thứ gì bất ngờ. Với bụi bay hai giây thì không sao.

```mermaid
flowchart LR
  ID[gl_VertexID] --> C[ô trong lưới]
  C --> U[toạ độ ảnh] --> F[màu]
  C --> R[số ngẫu nhiên cố định]
  T[thời gian] --> P[công thức vị trí]
  R --> P
  C --> P
```

Một chương trình WebGL2 **không có attribute nào** nghe lạ nhưng hợp lệ: chỉ cần gắn một VAO rỗng rồi gọi `drawArrays(gl.POINTS, 0, n)`.

## Viết lại

```ts title=src/lib/tgDust.ts
/** `image` là ảnh chụp phần tử, `box` là chỗ của nó trong canvas. Trả về số hạt. */
burst(image: HTMLCanvasElement, box: Burst['box'], maxParticles = 60_000) {
  // tin càng to thì hạt càng to, để số hạt không vượt trần
  const cell = Math.max(1.5, Math.sqrt((box.width * box.height) / maxParticles));
  const grid: [number, number] = [Math.ceil(box.width / cell), Math.ceil(box.height / cell)];
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const finished = new Promise<void>((done) => bursts.push({ texture, box, grid, cell, startedAt: performance.now(), done }));
  raf ||= requestAnimationFrame(frame);
  return { particles: grid[0] * grid[1], finished };
},
```

::: spoiler Xem toàn bộ src/lib/tgDust.ts

```ts title=src/lib/tgDust.ts
/**
 * Tin nhắn bị xoá thì tan thành bụi: mỗi hạt mang một mẩu ảnh của chính tin đó. Theo ý tưởng ThanosEffect của
 * Telegram Android. Viết lại từ đầu, không giữ trạng thái: vị trí mỗi hạt là một công thức theo thời gian.
 */
import { createProgram } from './tgGl';

const VERTEX = `#version 300 es
precision highp float;
uniform vec2 uCanvas, uOrigin, uSize, uGrid;
uniform float uTime, uCell, uDpr;
out vec2 vCenter;
out float vAlpha;

float random(vec2 p) { return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }

void main() {
  // không có bộ đệm nào: số thứ tự đỉnh tự nói nó là ô nào trong lưới
  float id = float(gl_VertexID);
  vec2 cell = vec2(mod(id, uGrid.x), floor(id / uGrid.x));
  vCenter = (cell + 0.5) / uGrid;

  // vệt tan đi từ trái sang phải, lởm chởm một chút cho đỡ thẳng hàng
  float t = max(0.0, uTime - vCenter.x * 0.55 - random(cell) * 0.12);
  float angle = random(cell + 1.7) * 6.28318;
  vec2 kick = vec2(cos(angle), sin(angle)) * mix(20.0, 70.0, random(cell + 4.1));
  // ma sát làm vận tốc giảm theo hàm mũ; quãng đường là tích phân của nó, tính thẳng ra được
  vec2 moved = kick * (1.0 - exp(-2.2 * t)) / 2.2;
  moved += vec2(14.0, -38.0) * t * t; // gió đẩy lên và sang phải

  float span = mix(0.55, 1.15, random(cell + 9.3));
  vAlpha = 1.0 - smoothstep(span * 0.45, span, t);
  vec2 position = uOrigin + vCenter * uSize + moved;
  gl_PointSize = uCell * uDpr;
  gl_Position = vec4(position.x / uCanvas.x * 2.0 - 1.0, 1.0 - position.y / uCanvas.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float; // uGrid có ở cả hai shader, độ chính xác phải giống nhau thì mới nối được
in vec2 vCenter;
in float vAlpha;
out vec4 color;
uniform sampler2D uImage;
uniform vec2 uGrid;
void main() {
  if (vAlpha <= 0.0) discard;
  // mỗi hạt vẽ đúng mẩu ảnh của ô mình, nên lúc chưa bay thì ghép lại liền như ảnh gốc
  color = texture(uImage, vCenter + (gl_PointCoord - 0.5) / uGrid) * vAlpha;
}`;

export const DUST_MS = 1900;

export function createDust(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!gl) return undefined;
  const { program, uniform } = createProgram(gl, VERTEX, FRAGMENT);
  const names = ['uCanvas', 'uOrigin', 'uSize', 'uGrid', 'uTime', 'uCell', 'uDpr', 'uImage'] as const;
  const at = Object.fromEntries(names.map((name) => [name, uniform(name)])) as Record<(typeof names)[number], WebGLUniformLocation | null>;
  const vao = gl.createVertexArray();
  interface Burst {
    texture: WebGLTexture;
    box: { x: number; y: number; width: number; height: number };
    grid: [number, number];
    cell: number;
    startedAt: number;
    done: () => void;
  }
  let bursts: Burst[] = [];
  let raf = 0;

  const frame = () => {
    const dpr = devicePixelRatio;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr);
    if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr);
    const now = performance.now();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.uniform2f(at.uCanvas, width, height);
    gl.uniform1f(at.uDpr, dpr);
    gl.uniform1i(at.uImage, 0);
    for (const burst of bursts) {
      gl.bindTexture(gl.TEXTURE_2D, burst.texture);
      gl.uniform2f(at.uOrigin, burst.box.x, burst.box.y);
      gl.uniform2f(at.uSize, burst.box.width, burst.box.height);
      gl.uniform2f(at.uGrid, ...burst.grid);
      gl.uniform1f(at.uCell, burst.cell);
      gl.uniform1f(at.uTime, (now - burst.startedAt) / 1000);
      gl.drawArrays(gl.POINTS, 0, burst.grid[0] * burst.grid[1]);
    }
    const over = bursts.filter((burst) => now - burst.startedAt > DUST_MS);
    bursts = bursts.filter((burst) => !over.includes(burst));
    for (const burst of over) {
      gl.deleteTexture(burst.texture);
      burst.done();
    }
    // hết hạt thì dừng hẳn vòng lặp, không để GPU vẽ khung trống
    raf = bursts.length ? requestAnimationFrame(frame) : 0;
  };

  return {
    /** `image` là ảnh chụp phần tử, `box` là chỗ của nó trong canvas. Trả về số hạt. */
    burst(image: HTMLCanvasElement, box: Burst['box'], maxParticles = 60_000) {
      // tin càng to thì hạt càng to, để số hạt không vượt trần
      const cell = Math.max(1.5, Math.sqrt((box.width * box.height) / maxParticles));
      const grid: [number, number] = [Math.ceil(box.width / cell), Math.ceil(box.height / cell)];
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const finished = new Promise<void>((done) => bursts.push({ texture, box, grid, cell, startedAt: performance.now(), done }));
      raf ||= requestAnimationFrame(frame);
      return { particles: grid[0] * grid[1], finished };
    },
    dispose() {
      cancelAnimationFrame(raf);
      for (const burst of bursts) gl.deleteTexture(burst.texture);
      bursts = [];
      gl.deleteProgram(program);
      gl.deleteVertexArray(vao);
    },
  };
}
```

:::

::: spoiler Xem toàn bộ src/lib/tgGl.ts

```ts title=src/lib/tgGl.ts
/** Vài hàm WebGL2 dùng chung cho demo hạt spoiler và hiệu ứng bụi. */
export function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string, feedback?: readonly string[]) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader); // chỉ đánh dấu, shader còn sống chừng nào program còn sống
  }
  // phải khai báo biến cần ghi ra TRƯỚC khi link
  if (feedback) gl.transformFeedbackVaryings(program, feedback, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getProgramInfoLog(program) || 'Không link được shader');
  }
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  return { program, uniform };
}
```

:::

## Đi qua code

- **Trừ độ trễ theo `vCenter.x`** cộng thêm chút ngẫu nhiên, để mép tan lởm chởm thay vì một vạch thẳng.
- **Fragment shader lấy đúng mẩu ảnh** quanh tâm ô, nên khi `t = 0` các hạt ghép khít thành ảnh gốc. Chỉ lấy một màu ở tâm thì tin nhoè ngay khung đầu, trông như bị giật.
- **Texture đã nhân sẵn độ mờ** (`UNPACK_PREMULTIPLY_ALPHA_WEBGL`) khớp với kiểu trộn `ONE, ONE_MINUS_SRC_ALPHA`. Thiếu một trong hai thì viền bo góc có quầng tối.
- **Hết hạt thì dừng vòng lặp** và xoá texture.
- **Demo tự vẽ lại bong bóng lên canvas 2D**, hỏi trình duyệt vị trí từng dòng chữ bằng `Range`, vì web không có API chụp DOM.

**Khác bản gốc:** công thức đóng thay cho transform feedback, hằng số chuyển động tự chọn, không có phần nhiễu loạn.

## Edge case và cạm bẫy

- **Chụp DOM:** thư viện như `html-to-image` bọc HTML vào SVG rồi vẽ, chậm vài chục mili giây và hỏng với ảnh khác nguồn. Nếu tin chỉ có chữ và ảnh, tự vẽ lại như demo vừa nhanh vừa đúng.
- **Ảnh khác nguồn** không có CORS thì `texImage2D` báo lỗi bảo mật.
- **Biến uniform dùng ở cả hai shader phải cùng độ chính xác.** `uGrid` khai `highp` bên vertex và `mediump` bên fragment thì chương trình không nối được. Bản đầu của demo này dính đúng lỗi đó.
- **`gl_PointSize` có trần** tuỳ máy, thường từ 64 trở lên. Hạt nhỏ nên không chạm tới.
- **Xoá 50 tin một lúc:** gộp thành một ảnh và một lần nổ, như Android làm với `views`.
- **Đừng chờ hiệu ứng rồi mới xoá dữ liệu.** Xoá ngay, hiệu ứng chỉ là hình.
- **`prefers-reduced-motion`** thì bỏ qua, xoá luôn. Demo có kiểm.

## Dùng trong dự án

Xoá thẻ, phá khối trong trò chơi xếp hình, ô bị loại. Nguyên tắc rút ra dùng rộng hơn: trước khi lưu trạng thái cho một hiệu ứng, thử hỏi **vị trí tại thời điểm t có tính thẳng được không**. Được thì code ngắn đi một nửa và không thể lệch. Bản [particles.ts](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/particles.ts) của Web A cũng theo lối này.

## Kiểm thử

Không có test tự động vì cần GPU. Khi sửa shader, cách kiểm nhanh là đặt `uTime` cố định bằng 0: các hạt phải ghép lại khít thành ảnh gốc.

## So với thư viện và chuẩn web

- **View Transitions API** chụp được DOM thật, nhưng ảnh chụp chỉ dùng được trong CSS, không lấy ra làm texture.
- **CSS `mask`** với ảnh nhiễu động cho kiểu "tan dần" đơn giản, không cần WebGL, không có hạt bay.
- **Đề xuất HTML-in-canvas** của WICG cho phép vẽ phần tử HTML vào canvas; vẫn đang thử nghiệm.

## Nguồn

Đọc từ [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), [Telegram cho iOS](https://github.com/TelegramMessenger/Telegram-iOS/tree/4334a025cf) (giấy phép GPL-2.0), [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (82 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Mở đầu*

- [Mở đầu: bên trong Telegram Web A](/blogs/learn-from-telegram-source-code)

*Phần 1: dữ liệu và đồng bộ*

- [#1 Gửi tin lạc quan, khớp tin thật bằng randomId](/blogs/telegram-optimistic-send)
- [#2 Lịch sử tin nhắn chia hai đảo](/blogs/telegram-message-history-islands)
- [#3 Lưu global state lúc rảnh, chỉ giữ phần cần](/blogs/telegram-persist-global-state)
- [#4 Gom update realtime theo nhịp animation](/blogs/telegram-realtime-update-batching)
- [#5 Store tự viết và diff danh sách có key](/blogs/telegram-teactn-store-fast-list)

*Phần 2: animation và giao diện*

- [#6 Animation sắp xếp danh sách chat không đo DOM](/blogs/telegram-chat-list-flip)
- [#7 Ảnh bay giữa hai cây DOM trong media viewer](/blogs/telegram-media-viewer-ghost)
- [#8 Bố cục album chọn theo hàm chi phí](/blogs/telegram-album-layout)
- [#9 Giờ gửi nằm gọn trong bong bóng chat](/blogs/telegram-bubble-meta-spacer)
- [#10 Composer biến hình, Transition và gạch chân tab](/blogs/telegram-composer-morph-transition)

*Phần 3: media, mobile, thông báo*

- [#11 Thumbnail 100 byte và viền sticker nén](/blogs/telegram-tiny-thumbnails)
- [#12 Player sticker: DPR, hạ fps, cache khung](/blogs/telegram-lottie-player)
- [#13 Mobile: --vh, bàn phím ảo, nhấn giữ, số điện thoại](/blogs/telegram-mobile-viewport-touch)
- [#14 Web Push không trùng và đánh dấu đã đọc](/blogs/telegram-push-dedupe-read-receipts)

*Phần 4: soạn tin, media, chi tiết UI*

- [#15 Rich text ⇄ entities, thanh định dạng nổi, nháp theo chat](/blogs/telegram-rich-text-entities)
- [#16 Ô nhập tự giãn, emoji phóng to, gom tin theo ngày/người/album](/blogs/telegram-auto-grow-input-grouping)
- [#17 Bảng emoji/sticker chỉ render nhóm đang xem](/blogs/telegram-emoji-picker-virtualization)
- [#18 mediaLoader gộp request, ảnh mờ sang nét, spinner không chớp](/blogs/telegram-media-loader-blur-buffering)
- [#19 Trình phát audio toàn cục và playlist](/blogs/telegram-global-audio-player)
- [#20 UiLoader chạy đua 700ms, ba mức animation](/blogs/telegram-ui-loader-animation-levels)
- [#21 PanZoom bằng matrix() trong media viewer](/blogs/telegram-panzoom-matrix)
- [#22 Ngày dính khi cuộn, khoá cuộn, dừng momentum iOS](/blogs/telegram-sticky-date-scroll-lock)
- [#23 Vùng thả file, nén ảnh trước khi gửi, copy ảnh](/blogs/telegram-drop-zone-compress-copy)
- [#24 Tiêu đề nhấp nháy và favicon đếm tin mới](/blogs/telegram-title-favicon-unread)

*Phần 5: lập lịch, worker, bộ nhớ, khởi động*

- [#25 Cổng chờ animation, xả việc theo lô 6ms](/blogs/telegram-heavy-animation-gate)
- [#26 Bắt layout thrashing bằng getter đã vá](/blogs/telegram-strict-dom-phases)
- [#27 Worker nối thẳng worker bằng MessageChannel](/blogs/telegram-worker-to-worker-port)
- [#28 Đồng hồ chung thay cho tin nhắn từng khung](/blogs/telegram-free-run-clock)
- [#29 Thay instance WASM để trả bộ nhớ](/blogs/telegram-wasm-heap-recycle)
- [#30 Bản chụp giao diện hiện trước khi JS tải xong](/blogs/telegram-boot-snapshot)
- [#31 Làm nóng lúc rảnh, tự giãn theo độ khựng](/blogs/telegram-idle-warmup)
- [#32 Cập nhật thư mục chat bằng so tham chiếu](/blogs/telegram-reference-diff-folders)
- [#33 Tự dò số phần tải song song](/blogs/telegram-adaptive-download-sessions)
- [#34 Web Locks báo tab kia đã đóng hoặc sập](/blogs/telegram-web-locks-peer-alive)

*Phần 6: kỹ thuật mới trong bản cuối 2026*

- [#35 Tô sáng chữ bằng CSS Custom Highlight](/blogs/telegram-css-custom-highlight)
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- [#40 Lớp phủ hiện chữ từng từ trên ô soạn](/blogs/telegram-word-reveal)
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
- [#42 Canvas ba màn hình tự dời theo cuộn](/blogs/telegram-shared-canvas-window)

*Phần 7: giao thức, bảo mật, đồng bộ*

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- [#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự](/blogs/telegram-invoke-after)
- [#45 Mật khẩu không bao giờ rời máy: SRP](/blogs/telegram-srp-password)
- [#46 Bốn emoji bắt kẻ nghe lén cuộc gọi](/blogs/telegram-emoji-fingerprint)
- [#47 Để file ở CDN mà không cần tin CDN](/blogs/telegram-untrusted-cdn)
- [#48 Cây Merkle cắt tỉa: kiểm và sửa khi chỉ giữ 32 byte](/blogs/telegram-merkle-proof)
- [#49 Hỏi “có gì đổi không” bằng một con số](/blogs/telegram-list-hash)
- [#50 Link file hết hạn, hỏi lại nơi đã thấy](/blogs/telegram-file-reference)
- [#51 Huỷ việc chung khi người cuối cùng rút lui](/blogs/telegram-shared-abort)

*Phần 8: cấu trúc dữ liệu và lưu trữ*

- [#52 ID chừa chỗ cho tin đang gửi](/blogs/telegram-fractional-id)
- [#53 Danh sách phân trang chỉ hiện tới chỗ chắc chắn](/blogs/telegram-chat-list-frontier)
- [#54 Binlog: rút điện lúc nào cũng mở lại được](/blogs/telegram-binlog)
- [#55 Map lớn mà không khựng khi nới](/blogs/telegram-hash-split)
- [#56 Xếp hạng hay dùng bằng điểm tự phai](/blogs/telegram-decay-rating)
- [#57 Làm tròn phần trăm bình chọn cho công bằng](/blogs/telegram-poll-percent)

*Phần 9: đồ hoạ và chuyển động*

- [#58 Hàng vạn hạt che spoiler chạy trên GPU](/blogs/telegram-spoiler-particles)
- **#59 Tin nhắn tan thành bụi, không cần bộ đệm hạt** (bài này)
- [#60 Đốm sáng giọng nói bằng đường Bézier khép kín](/blogs/telegram-voice-blob)
- [#61 Nền chữ nhiều dòng bo cả góc lõm](/blogs/telegram-text-background)
- [#62 Đổi đích giữa chừng mà không khựng](/blogs/telegram-velocity-carry)
- [#63 Chữ đổi, chỉ phần khác nhau chuyển động](/blogs/telegram-animated-text)

*Phần 10: hiệu năng, vẽ và bố cục*

- [#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên](/blogs/telegram-bake-layers)
- [#65 Chỉ đo vị trí khi có gì có thể đã đổi](/blogs/telegram-layout-watch)
- [#66 contain: chèn một tin mà không vẽ lại cả nghìn tin](/blogs/telegram-css-contain)
- [#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính](/blogs/telegram-async-layout)
- [#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước](/blogs/telegram-nine-slice)
- [#69 Làm mờ ảnh, bán kính nào cũng một giá](/blogs/telegram-fast-blur)
- [#70 Cache sticker động bằng phần chênh lệch](/blogs/telegram-frame-delta)

*Phần 11: hiệu năng, CPU và cấu trúc dữ liệu*

- [#71 Bảng băm phẳng, khoá nằm liền nhau](/blogs/telegram-flat-map)
- [#72 Nghìn hẹn giờ, một setTimeout](/blogs/telegram-timer-heap)
- [#73 Kéo vùng chọn trên triệu điểm](/blogs/telegram-range-tree)
- [#74 Tách số 62 bit trong vài mili giây](/blogs/telegram-factor-pq)
- [#75 Cái giá của toLocaleTimeString trong vòng lặp](/blogs/telegram-date-format)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
