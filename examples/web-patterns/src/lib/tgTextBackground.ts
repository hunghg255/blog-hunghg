/**
 * Nền bo góc ôm theo từng dòng chữ, cả góc lồi lẫn góc lõm. Theo ý tưởng createTextBackgroundPath.ts của
 * Telegram Web K. Viết lại từ đầu.
 */
export interface Line {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Hai mép lệch nhau ít hơn `snap` thì cho bằng nhau: bậc thang 1px trông như lỗi chứ không như thiết kế. */
export function snapEdges(lines: readonly Line[], snap: number) {
  const out = lines.map((line) => ({ ...line }));
  for (const [edge, pick] of [
    ['left', Math.min],
    ['right', Math.max],
  ] as const) {
    for (let start = 0; start < out.length; ) {
      let end = start + 1;
      let value = out[start][edge];
      while (end < out.length && Math.abs(out[end][edge] - value) < snap) value = pick(value, out[end++][edge]);
      for (let i = start; i < end; i++) out[i][edge] = value;
      start = end;
    }
  }
  return out;
}

export function textBackgroundPath(lines: readonly Line[], radius: number) {
  if (!lines.length) return '';
  // đi xuôi kim đồng hồ: xuống theo mép phải, rồi lên theo mép trái. Chỉ cần danh sách đỉnh, bo góc là việc của hàm dưới
  const corners: [number, number][] = [];
  const add = (x: number, y: number) => {
    const last = corners.at(-1);
    if (last && last[0] === x && last[1] === y) return;
    corners.push([x, y]);
  };
  lines.forEach((line, i) => {
    add(line.right, i ? lines[i - 1].bottom : line.top);
    add(line.right, line.bottom);
  });
  [...lines].reverse().forEach((line, i, reversed) => {
    add(line.left, line.bottom);
    add(line.left, i < reversed.length - 1 ? reversed[i + 1].bottom : line.top);
  });
  return roundCorners(dropStraight(corners), radius);
}

/** Bỏ đỉnh nằm giữa một đoạn thẳng: bo góc ở đó chỉ sinh ra cung tròn thừa. */
function dropStraight(points: [number, number][]) {
  return points.filter(([x, y], i) => {
    const [px, py] = points.at(i - 1)!;
    const [nx, ny] = points[(i + 1) % points.length];
    return (x - px) * (ny - y) !== (y - py) * (nx - x);
  });
}

function roundCorners(points: [number, number][], radius: number) {
  const parts: string[] = [];
  points.forEach(([x, y], i) => {
    const [px, py] = points.at(i - 1)!;
    const [nx, ny] = points[(i + 1) % points.length];
    const before = Math.hypot(x - px, y - py);
    const after = Math.hypot(nx - x, ny - y);
    // hai góc ở hai đầu một bậc thang chia nhau chiều dài của nó, nên mỗi góc chỉ được lấy tối đa một nửa
    const r = Math.min(radius, before / 2, after / 2);
    const from = `${x - ((x - px) / before) * r} ${y - ((y - py) / before) * r}`;
    const to = `${x + ((nx - x) / after) * r} ${y + ((ny - y) / after) * r}`;
    // dấu của tích có hướng cho biết rẽ phải (góc lồi) hay rẽ trái (góc lõm)
    const sweep = (x - px) * (ny - y) - (y - py) * (nx - x) > 0 ? 1 : 0;
    parts.push(`${i ? 'L' : 'M'}${from}A${r} ${r} 0 0 ${sweep} ${to}`);
  });
  return `${parts.join('')}Z`;
}

/** Đo từng dòng thật của một đoạn chữ, tính theo góc trên trái của `container`. */
export function measureLines(element: Element, container: Element, paddingX = 0): Line[] {
  const range = document.createRange();
  range.selectNodeContents(element);
  const origin = container.getBoundingClientRect();
  const lines: Line[] = [];
  for (const rect of range.getClientRects()) {
    if (!rect.width) continue;
    const left = rect.left - origin.left - paddingX;
    const right = rect.right - origin.left + paddingX;
    const top = rect.top - origin.top;
    const last = lines.at(-1);
    // một dòng có thể gồm nhiều hình chữ nhật (chữ đậm, link): gộp lại theo toạ độ dọc
    if (last && top < last.bottom - rect.height / 2) {
      last.left = Math.min(last.left, left);
      last.right = Math.max(last.right, right);
      last.bottom = Math.max(last.bottom, rect.bottom - origin.top);
    } else lines.push({ left, right, top, bottom: rect.bottom - origin.top });
  }
  return lines;
}
