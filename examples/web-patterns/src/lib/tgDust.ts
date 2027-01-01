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
