/**
 * Đốm sáng méo mó theo giọng nói quanh nút micro. Theo ý tưởng BlobDrawable của Telegram Android. Viết lại từ đầu, vẽ ra path SVG.
 */
interface Spoke {
  radius: number;
  angle: number;
}

interface BlobPoint {
  from: Spoke;
  to: Spoke;
  progress: number;
  speed: number;
}

export interface BlobOptions {
  points: number;
  minRadius: number;
  maxRadius: number;
  random?: () => number;
}

const mixOf = (a: number, b: number, t: number) => a + (b - a) * t;

export class VoiceBlob {
  private points: BlobPoint[];
  private options: BlobOptions;
  private random: () => number;
  /** độ dài tay nắm để N đoạn bezier bậc ba ghép thành hình tròn, tính theo bán kính */
  private handle: number;

  constructor(options: BlobOptions) {
    this.options = options;
    this.random = options.random ?? Math.random;
    this.handle = (4 / 3) * Math.tan(Math.PI / (2 * options.points));
    this.points = Array.from({ length: options.points }, (_, i) => ({
      from: this.spoke(i),
      to: this.spoke(i),
      progress: this.random(),
      speed: mixOf(0.85, 1, this.random()),
    }));
  }

  private spoke(i: number): Spoke {
    const { points, minRadius, maxRadius } = this.options;
    const step = (Math.PI * 2) / points;
    return {
      radius: mixOf(minRadius, maxRadius, this.random()),
      angle: step * (i + (this.random() * 2 - 1) * 0.05), // lệch góc rất ít: lệch nhiều là hai điểm vượt mặt nhau
    };
  }

  /** `level` từ 0 tới 1. Nói to thì các điểm đi nhanh hơn, không phải xa hơn. */
  update(deltaMs: number, level: number) {
    this.points.forEach((point, i) => {
      point.progress += (deltaMs / 1000) * point.speed * mixOf(0.8, 9, level);
      if (point.progress < 1) return;
      // tới đích: đích cũ thành điểm xuất phát, nên không có chỗ nào nhảy
      point.progress = 0;
      point.from = point.to;
      point.to = this.spoke(i);
    });
  }

  private at(i: number): Spoke {
    const { from, to, progress } = this.points[i % this.points.length];
    const wrap = i >= this.points.length ? Math.PI * 2 : 0;
    return { radius: mixOf(from.radius, to.radius, progress), angle: mixOf(from.angle, to.angle, progress) + wrap };
  }

  path(cx: number, cy: number, scale = 1) {
    const place = (angle: number, radius: number, along: number) => {
      // điểm trên tia `angle`, rồi dịch `along` theo tiếp tuyến
      const x = cx + (Math.sin(angle) * radius + Math.cos(angle) * along) * scale;
      const y = cy + (-Math.cos(angle) * radius + Math.sin(angle) * along) * scale;
      return `${x.toFixed(2)} ${y.toFixed(2)}`;
    };
    let d = '';
    for (let i = 0; i < this.points.length; i++) {
      const a = this.at(i);
      const b = this.at(i + 1);
      const length = this.handle * ((a.radius + b.radius) / 2);
      if (!i) d = `M${place(a.angle, a.radius, 0)}`;
      // tay nắm vuông góc với tia ở cả hai đầu, nên hai đoạn cong gặp nhau không bị gãy
      d += `C${place(a.angle, a.radius, length)} ${place(b.angle, b.radius, -length)} ${place(b.angle, b.radius, 0)}`;
    }
    return `${d}Z`;
  }
}

/** Âm lượng đo được nhảy giật. Lên nhanh, xuống chậm, và luôn đi từng chút về phía số mới. */
export class SmoothLevel {
  value = 0;
  private target = 0;
  private speed = 0;
  set(target: number) {
    this.target = target;
    this.speed = (target - this.value) / (target > this.value ? 140 : 300);
  }
  update(deltaMs: number) {
    const next = this.value + this.speed * deltaMs;
    this.value = this.speed > 0 ? Math.min(next, this.target) : Math.max(next, this.target);
    return this.value;
  }
}
