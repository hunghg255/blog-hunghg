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
