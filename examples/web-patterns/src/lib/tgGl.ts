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
