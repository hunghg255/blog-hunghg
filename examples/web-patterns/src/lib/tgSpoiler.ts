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
