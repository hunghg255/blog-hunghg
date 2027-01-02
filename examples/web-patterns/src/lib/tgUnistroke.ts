/**
 * Nhận ra hình vẽ tay một nét: so nét với vài mẫu, không cần máy học.
 * Theo ý tưởng ShapeDetector của Telegram Android (thuật toán $1 Unistroke Recognizer). Viết lại từ đầu.
 */
export interface Point {
  x: number;
  y: number;
}
export interface Template {
  name: string;
  points: Point[];
}

const COUNT = 48;
const SIZE = 250;
const HALF_DIAGONAL = (SIZE * Math.SQRT2) / 2;
const GOLDEN = (Math.sqrt(5) - 1) / 2;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Rải lại nét thành `count` điểm cách đều: vẽ nhanh hay chậm cũng ra như nhau. */
export function resample(points: Point[], count = COUNT): Point[] {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  const step = total / (count - 1);
  const out = [points[0]];
  let walked = 0;
  for (let i = 1; i < points.length && out.length < count - 1; i++) {
    const length = distance(points[i - 1], points[i]);
    // một đoạn dài có thể chứa nhiều điểm mới
    while (length && walked + length >= step * out.length && out.length < count - 1) {
      const t = (step * out.length - walked) / length;
      out.push({ x: points[i - 1].x + t * (points[i].x - points[i - 1].x), y: points[i - 1].y + t * (points[i].y - points[i - 1].y) });
    }
    walked += length;
  }
  while (out.length < count) out.push(points[points.length - 1]);
  return out;
}

function center(points: Point[]): Point {
  return { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length };
}

/** Xoay cho điểm đầu nằm đúng hướng, co về ô vuông, dời tâm về gốc. */
export function normalize(stroke: Point[]): Point[] {
  const points = resample(stroke);
  const c = center(points);
  const angle = -Math.atan2(c.y - points[0].y, c.x - points[0].x);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const turned = points.map(({ x, y }) => ({ x: (x - c.x) * cos - (y - c.y) * sin, y: (x - c.x) * sin + (y - c.y) * cos }));
  const xs = turned.map((p) => p.x);
  const ys = turned.map((p) => p.y);
  // || 1: một nét thẳng tuyệt đối có bề cao bằng 0
  const scaleX = SIZE / (Math.max(...xs) - Math.min(...xs) || 1);
  const scaleY = SIZE / (Math.max(...ys) - Math.min(...ys) || 1);
  const scaled = turned.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY }));
  const shift = center(scaled);
  return scaled.map((p) => ({ x: p.x - shift.x, y: p.y - shift.y }));
}

function distanceAt(points: Point[], template: Point[], angle: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const { x, y } = points[i];
    sum += Math.hypot(x * cos - y * sin - template[i].x, x * sin + y * cos - template[i].y);
  }
  return sum / points.length;
}

/** Tìm góc khớp nhất bằng lát cắt vàng: mỗi bước chỉ tính thêm một góc. */
function bestDistance(points: Point[], template: Point[], range = Math.PI / 4, precision = Math.PI / 90) {
  let [low, high] = [-range, range];
  let x1 = high - GOLDEN * (high - low);
  let x2 = low + GOLDEN * (high - low);
  let f1 = distanceAt(points, template, x1);
  let f2 = distanceAt(points, template, x2);
  while (high - low > precision) {
    if (f1 < f2) {
      [high, x2, f2] = [x2, x1, f1];
      x1 = high - GOLDEN * (high - low);
      f1 = distanceAt(points, template, x1);
    } else {
      [low, x1, f1] = [x1, x2, f2];
      x2 = low + GOLDEN * (high - low);
      f2 = distanceAt(points, template, x2);
    }
  }
  return Math.min(f1, f2);
}

/** Điểm 0..1 cho từng mẫu, cao nhất đứng đầu. Dưới 0,8 thì nên coi như không nhận ra. */
export function recognize(stroke: Point[], templates: Template[]) {
  const points = normalize(stroke);
  return templates
    .map(({ name, points: template }) => ({ name, score: 1 - bestDistance(points, template) / HALF_DIAGONAL }))
    .sort((a, b) => b.score - a.score);
}

/** Vài mẫu dựng bằng công thức, mỗi hình hai chiều vẽ. */
export function builtinTemplates(): Template[] {
  const corners = (list: number[][]) => list.map(([x, y]) => ({ x, y }));
  const shapes: Record<string, Point[]> = {
    'hình tròn': Array.from({ length: 49 }, (_, i) => ({ x: Math.sin((i / 48) * 2 * Math.PI), y: -Math.cos((i / 48) * 2 * Math.PI) })),
    'hình chữ nhật': corners([[0, 0], [3, 0], [3, 2], [0, 2], [0, 0]]),
    'tam giác': corners([[1, 0], [2, 1.8], [0, 1.8], [1, 0]]),
    'ngôi sao': Array.from({ length: 6 }, (_, i) => ({ x: Math.sin(i * 0.8 * Math.PI), y: -Math.cos(i * 0.8 * Math.PI) })),
    'mũi tên': corners([[0, 0], [10, 0], [7, -3], [10, 0], [7, 3]]),
  };
  return Object.entries(shapes).flatMap(([name, points]) => [
    { name, points: normalize(points) },
    { name, points: normalize([...points].reverse()) },
  ]);
}
