---
title: 'Học từ Telegram #58: Hàng vạn hạt che spoiler, JavaScript không đụng tới hạt nào'
description: 'Lớp hạt lấp lánh che chữ spoiler chạy hoàn toàn trên GPU. Mỗi khung, card đồ hoạ vừa vẽ hạt vừa tự tính vị trí cho khung sau, nhờ transform feedback của WebGL2.'
date: '2027-01-01T09:06'
series: telegram
seriesOrder: 58
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-spoiler-particles.png
tags: ['telegram', 'webgl', 'animation', 'performance', 'canvas']
---

Chữ spoiler trên Telegram nằm dưới một đám hạt lấp lánh. Chạm vào, đám hạt mở ra từ đúng chỗ chạm. Làm bằng canvas 2D thì mỗi hạt là vài phép tính và một lệnh vẽ; vài nghìn hạt, vài ô spoiler trên màn hình, là CPU bận suốt.

Telegram để GPU lo cả hai việc: **vẽ** và **tính**. Mỗi khung hình, JavaScript gửi đi vài con số (giờ, bước thời gian, kích thước) và gọi đúng một lệnh vẽ. Vị trí các hạt chưa từng đi qua JavaScript. Tính năng làm được điều này tên là *transform feedback*, có sẵn trong WebGL2 mà rất ít bài nhắc tới.

> [!TIP]
> **Tóm tắt**
> - Trạng thái hạt (vị trí, vận tốc, tuổi) nằm trong một bộ đệm trên GPU. Vertex shader đọc nó, tính khung sau, và **ghi ra bộ đệm thứ hai**.
> - Khung sau thì đổi vai hai bộ đệm.
> - Hạt chảy theo *curl noise*: trường vận tốc không có chỗ nào dồn cục lại.
> - Hạt hết tuổi được sinh lại ở chỗ khác đúng lúc nó trong suốt, nên không ai thấy nó nhảy.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-spoiler-particles" title="Demo tg-spoiler-particles" loading="lazy" style="height: 440px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-spoiler-particles" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgSpoiler.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgSpoiler.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm vào đám hạt: lỗ hổng toả ra từ chỗ bấm và đẩy hạt ra rìa. Kéo thanh số hạt lên 120.000 và nhìn số khung hình mỗi giây. Tôi mới chạy shader này bằng GPU giả lập để kiểm hình vẽ, chưa đo tốc độ trên card thật, nên con số trên máy bạn mới là số đáng tin.

## Telegram làm thế nào?

### Ghi kết quả shader ra bộ đệm

Khi link chương trình, [linkSpoilerProgram](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/dotRendererProgram.ts#L63-L83) trong Web K khai báo những biến nào của vertex shader phải được giữ lại:

```ts
gl.transformFeedbackVaryings(program, SPOILER_TF_VARYINGS, gl.INTERLEAVED_ATTRIBS);
gl.linkProgram(program);
```

Bốn biến: vị trí, vận tốc, tuổi, thời gian sống; tổng cộng [24 byte mỗi hạt](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/dotRendererProgram.ts#L13-L14). [drawSpoilerParticles](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/dotRendererProgram.ts#L85-L106) vẽ: bộ đệm thứ nhất gắn làm đầu vào, bộ đệm thứ hai gắn làm đầu ra, `drawArrays` một lần.

### Hạt chảy, không bay loạn

[spoiler_vertex.glsl](https://github.com/morethanwords/tweb/blob/1ae8c3d000/public/assets/img/spoiler_vertex.glsl#L74-L86) tính lực đẩy từ `curlNoise`. Lấy nhiễu thường làm hướng đi thì có chỗ mọi hạt dồn về, có chỗ trống trơn. Lấy **curl** (độ xoáy) của nhiễu thì vào bao nhiêu ra bấy nhiêu, đám hạt giữ độ đều mãi mãi.

Vận tốc được [nhân với hệ số cản và chặn trần](https://github.com/morethanwords/tweb/blob/1ae8c3d000/public/assets/img/spoiler_vertex.glsl#L116-L125), rồi vị trí đi vòng: ra mép phải thì vào lại mép trái, bằng `fract`.

### Bao nhiêu hạt

[getDefaultParticlesCount](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/dotRendererCore.ts#L40-L42) tính theo diện tích, kẹp giữa 500 và 10.000, và điện thoại chỉ được một nửa máy tính. Spoiler chữ nhân thêm bốn lần với hạt nhỏ hơn. Mật độ điểm ảnh bị chặn ở 2.

Bản mới còn có [spoilerRenderer.worker.ts](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/components/spoilerRenderer.worker.ts), chuyển cả việc vẽ sang worker qua OffscreenCanvas.

## Cơ chế bên dưới

```mermaid
flowchart LR
  A[bộ đệm A: trạng thái khung n] --> V[vertex shader]
  V --> S[vẽ ra màn hình]
  V --> B[bộ đệm B: trạng thái khung n+1]
  B -. khung sau đổi vai .-> V
```

Không được đọc và ghi cùng một bộ đệm trong một lệnh vẽ, vì thứ tự xử lý các đỉnh không xác định. Hai bộ đệm đổi vai là cách chuẩn, tên thường gọi là *ping-pong*.

Trước WebGL2, muốn GPU nhớ trạng thái phải mã hoá vị trí thành màu rồi lưu vào texture. Chạy được, nhưng lằng nhằng hơn nhiều.

**Curl trong mặt phẳng hai chiều** rất rẻ: có một hàm độ cao, lấy độ dốc của nó, xoay 90 độ. Hạt đi **theo đường đồng mức** thay vì lăn xuống dốc.

## Viết lại

Shader và vòng vẽ nằm trong một file. Đoạn đáng xem nhất là thân vòng lặp, nơi hai bộ đệm đổi vai:

```ts title=src/lib/tgSpoiler.ts
gl.bindVertexArray(sides[current].vao);
gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, sides[1 - current].buffer);
gl.beginTransformFeedback(gl.POINTS);
gl.drawArrays(gl.POINTS, 0, count); // một lệnh: vừa vẽ khung này, vừa ghi trạng thái cho khung sau
gl.endTransformFeedback();
gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
gl.bindVertexArray(null);
current = 1 - current;
```

::: spoiler Xem toàn bộ src/lib/tgSpoiler.ts

```ts title=src/lib/tgSpoiler.ts
/**
 * Lớp hạt che chữ spoiler: GPU vừa vẽ vừa tự tính vị trí khung sau, JavaScript không đụng tới hạt nào.
 * Theo ý tưởng dotRenderer của Telegram Web K (WebGL2 transform feedback). Shader viết lại từ đầu.
 */
import { createProgram } from './tgGl';

const STRIDE = 24; // 6 số float: vị trí 2, vận tốc 2, tuổi 1, thời gian sống 1

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec2 aVelocity;
layout(location = 2) in vec2 aLife;
out vec2 vPosition;
out vec2 vVelocity;
out vec2 vLife;
out float vAlpha;
uniform vec2 uSize;
uniform float uTime, uDelta, uPoint;
uniform vec3 uHole; // tâm và bán kính vùng đã mở

float random(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }

// Trường vận tốc lấy từ đạo hàm của một "độ cao" rồi xoay 90 độ: hạt chảy vòng quanh, không dồn cục
vec2 flow(vec2 p, float t) {
  vec2 slope = vec2(0.0);
  slope += vec2(0.050, 0.031) * cos(dot(p, vec2(0.050, 0.031)) + t * 1.3);
  slope += vec2(-0.037, 0.058) * cos(dot(p, vec2(-0.037, 0.058)) - t * 1.7);
  slope += vec2(0.091, -0.023) * cos(dot(p, vec2(0.091, -0.023)) + t * 0.9);
  return vec2(slope.y, -slope.x);
}

void main() {
  vec2 position = aPosition;
  vec2 velocity = aVelocity;
  vec2 life = aLife;
  life.x += uDelta / life.y;
  if (life.x >= 1.0) {
    // hết tuổi: sinh lại ở chỗ ngẫu nhiên. Lúc này độ mờ bằng 0 nên không ai thấy nó nhảy
    float id = float(gl_VertexID);
    position = uSize * vec2(random(vec2(id, uTime)), random(vec2(uTime, id + 7.0)));
    velocity = vec2(0.0);
    life = vec2(0.0, 0.6 + 1.6 * random(vec2(id + 3.0, uTime)));
  }
  velocity += flow(position, uTime + life.y) * 900.0 * uDelta;
  velocity *= exp(-3.0 * uDelta);
  vec2 away = position - uHole.xy;
  float edge = uHole.z - length(away);
  if (uHole.z > 0.0 && edge > -12.0) velocity += normalize(away + 0.01) * 600.0 * uDelta;
  position = mod(position + velocity * uDelta, uSize);

  vPosition = position;
  vVelocity = velocity;
  vLife = life;
  vAlpha = sin(life.x * 3.14159) * (edge > 0.0 && uHole.z > 0.0 ? 0.0 : 1.0);
  gl_PointSize = uPoint;
  vec2 clip = position / uSize * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
in float vAlpha;
out vec4 color;
uniform vec3 uColor;
void main() {
  float a = vAlpha * smoothstep(0.5, 0.3, length(gl_PointCoord - 0.5));
  color = vec4(uColor * a, a);
}`;

export function createSpoiler(canvas: HTMLCanvasElement, { count, color }: { count: number; color: [number, number, number] }) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!gl) return undefined;
  const dpr = Math.min(2, devicePixelRatio);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;

  const { program, uniform } = createProgram(gl, VERTEX, FRAGMENT, ['vPosition', 'vVelocity', 'vLife']);
  const names = ['uSize', 'uTime', 'uDelta', 'uPoint', 'uHole', 'uColor'] as const;
  const at = Object.fromEntries(names.map((name) => [name, uniform(name)])) as Record<(typeof names)[number], WebGLUniformLocation | null>;

  // CPU chỉ gieo hạt đúng một lần
  const seed = new Float32Array((count * STRIDE) / 4);
  for (let i = 0; i < count; i++) seed.set([Math.random() * width, Math.random() * height, 0, 0, Math.random(), 0.6 + Math.random() * 1.6], i * 6);

  // hai bộ đệm: khung này đọc A ghi B, khung sau đọc B ghi A. Không được vừa đọc vừa ghi một bộ đệm
  const sides = [seed, seed.byteLength].map((data) => {
    const buffer = gl.createBuffer();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data as Float32Array<ArrayBuffer>, gl.DYNAMIC_COPY);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 2, gl.FLOAT, false, STRIDE, i * 8);
    }
    return { buffer, vao };
  });
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  let current = 0;
  let last = performance.now();
  let raf = 0;
  let time = Math.random() * 100;
  let hole: { x: number; y: number; startedAt: number } | undefined;

  const frame = () => {
    const now = performance.now();
    const delta = Math.min(0.05, (now - last) / 1000); // tab vừa hiện lại thì đừng nhảy một bước dài
    last = now;
    time += delta;
    const radius = hole ? Math.max(0.01, ((now - hole.startedAt) / 450) ** 2 * Math.hypot(width, height)) : 0;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program);
    gl.uniform2f(at.uSize, width, height);
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uDelta, delta);
    gl.uniform1f(at.uPoint, 2 * dpr);
    gl.uniform3f(at.uHole, hole?.x ?? 0, hole?.y ?? 0, radius);
    gl.uniform3f(at.uColor, ...color);

    gl.bindVertexArray(sides[current].vao);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, sides[1 - current].buffer);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, count); // một lệnh: vừa vẽ khung này, vừa ghi trạng thái cho khung sau
    gl.endTransformFeedback();
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindVertexArray(null);
    current = 1 - current;

    if (!hole || radius < Math.hypot(width, height) * 1.1) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    /** Mở từ chỗ bấm, toả ra. Trả về vị trí để CSS cắt lớp chữ theo cùng nhịp. */
    reveal(x: number, y: number) {
      hole ??= { x, y, startedAt: performance.now() };
    },
    dispose() {
      cancelAnimationFrame(raf);
      // không gọi loseContext: StrictMode chạy effect hai lần trên cùng một canvas
      for (const { buffer, vao } of sides) {
        gl.deleteBuffer(buffer);
        gl.deleteVertexArray(vao);
      }
      gl.deleteProgram(program);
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

- **`flow` dùng ba sóng cos thay cho hàm nhiễu.** Đạo hàm viết tay được, không phải lấy mẫu nhiều lần như `curlNoise` của bản gốc. Nhìn kỹ thì thấy lặp lại; với lớp che chữ thì không ai nhìn kỹ.
- **`gl_VertexID`** cho mỗi hạt một số riêng để lấy ngẫu nhiên mà không cần thêm dữ liệu.
- **`Math.min(0.05, …)`** chặn bước thời gian. Tab ẩn 10 giây rồi hiện lại mà không chặn thì mọi hạt bay vọt đi.
- **Chữ bên dưới mở bằng CSS `clip-path: circle()`** cùng tâm với lỗ hổng. Chữ là chữ thật, chọn và chép được sau khi mở.
- **Mở xong thì dừng vòng lặp**, không để GPU vẽ khung trống.

**Khác bản gốc:** shader viết mới, mỗi ô spoiler một canvas. Web K dùng chung một mô phỏng cho nhiều ô.

## Edge case và cạm bẫy

- **Mỗi trang chỉ được chừng 16 context WebGL** (Chrome). Một canvas cho mỗi spoiler trong khung chat dài là vượt ngay, context cũ nhất bị thu hồi. Phải dùng chung một canvas, như [bài 42](/blogs/telegram-shared-canvas-window).
- **Spoiler là che mắt, không phải bảo mật.** Chữ vẫn nằm trong HTML.
- **Trình đọc màn hình** đọc luôn nội dung nếu không có `aria-hidden` và nhãn "bấm để mở".
- **`prefers-reduced-motion`:** thay hạt bằng một lớp mờ đứng yên.
- **Mất context:** máy ngủ hoặc driver khởi động lại thì nghe `webglcontextlost` và tạo lại. Demo bỏ phần này.

## Dùng trong dự án

Transform feedback hợp với mọi thứ "rất nhiều phần tử, luật giống nhau, không cần JavaScript biết kết quả": tuyết, pháo hoa chúc mừng thắng ván, nền động. Khi JavaScript **cần** biết vị trí (để va chạm, để bấm trúng) thì cách này không hợp, vì đọc ngược từ GPU rất chậm.

Với Three.js, cùng ý tưởng là `GPUComputationRenderer` (bằng texture), hoặc compute shader khi chạy WebGPU.

## Kiểm thử

Shader không chạy được trong Node nên bài này không có test tự động. Kiểm bằng mắt: kéo số hạt từ thấp tới cao, mở và che lại nhiều lần, rồi để yên vài phút xem đám hạt còn đều không. Hạt dồn cục dần là trường vận tốc có lỗi.

## So với thư viện và chuẩn web

- **CSS Paint Worklet** cũng vẽ được lớp hạt kiểu này, tính bằng CPU và chỉ có ở Chromium.
- **WebGPU compute shader** là con đường chính thống cho việc tính trên GPU, và giờ đã có ở nhiều trình duyệt. WebGL2 vẫn phủ rộng hơn.
- **tsParticles** và các thư viện canvas 2D tính bằng CPU: dễ dùng, hợp với vài trăm hạt.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng. Shader gốc ghi tên tác giả ở cuối file.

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

- **#58 Hàng vạn hạt che spoiler chạy trên GPU** (bài này)
- [#59 Tin nhắn tan thành bụi, không cần bộ đệm hạt](/blogs/telegram-dust)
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
