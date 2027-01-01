/**
 * Vẽ khung bo góc có bóng đổ đúng một lần vào một ảnh nhỏ, rồi kéo giãn phần giữa cho mọi kích thước.
 * Theo ý tưởng MessageDrawable của Telegram Android, nơi bong bóng chat là một ảnh chín mảnh. Viết lại từ đầu.
 */
export interface BoxStyle {
  radius: number;
  color: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetY: number;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Cách thẳng: mỗi khung tự làm mờ bóng của nó. */
export function drawBox(ctx: Context, style: BoxStyle, x: number, y: number, width: number, height: number) {
  ctx.save();
  ctx.fillStyle = style.color;
  ctx.shadowColor = style.shadowColor;
  ctx.shadowBlur = style.shadowBlur;
  ctx.shadowOffsetY = style.shadowOffsetY;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, style.radius);
  ctx.fill();
  ctx.restore();
}

export class NineSlice {
  private image: OffscreenCanvas;
  /** phần bóng tràn ra ngoài khung, và bề dày của góc trong ảnh */
  private margin: number;
  private corner: number;
  private scale: number;

  constructor(style: BoxStyle, scale = 1) {
    // bóng lan ra ngoài cỡ shadowBlur, cộng độ lệch
    this.margin = Math.ceil(style.shadowBlur + Math.abs(style.shadowOffsetY));
    // góc phải đủ rộng để chứa cả phần bóng ăn vào trong, nếu không mép kéo giãn sẽ lộ vệt
    this.corner = this.margin + Math.ceil(Math.max(style.radius, style.shadowBlur));
    this.scale = scale;
    const size = this.corner * 2 + 2; // chừa đúng 2 điểm ở giữa để kéo giãn
    this.image = new OffscreenCanvas(size * scale, size * scale);
    const ctx = this.image.getContext('2d')!;
    ctx.scale(scale, scale);
    // shadowBlur không đi theo scale của canvas, nên phải nhân tay
    const scaled = { ...style, shadowBlur: style.shadowBlur * scale, shadowOffsetY: style.shadowOffsetY * scale };
    drawBox(ctx, scaled, this.margin, this.margin, size - 2 * this.margin, size - 2 * this.margin);
  }

  draw(ctx: Context, x: number, y: number, width: number, height: number) {
    const { image, margin, corner, scale } = this;
    // [chỗ trong ảnh, dài trong ảnh, chỗ trên màn hình, dài trên màn hình] cho ba khúc của mỗi trục
    const cuts = (start: number, length: number) => {
      const from = start - margin;
      const middle = length + 2 * margin - 2 * corner;
      return [
        [0, corner, from, corner],
        [corner, 2, from + corner, middle],
        [corner + 2, corner, from + corner + middle, corner],
      ];
    };
    for (const [sy, sh, dy, dh] of cuts(y, height)) {
      for (const [sx, sw, dx, dw] of cuts(x, width)) {
        if (dw > 0 && dh > 0) ctx.drawImage(image, sx * scale, sy * scale, sw * scale, sh * scale, dx, dy, dw, dh);
      }
    }
  }
}
