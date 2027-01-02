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
  /** bề rộng cái đuôi ở góc dưới bên trái, nằm trong khung. 0 là không có đuôi. */
  tail?: number;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Bong bóng chat: khung bo góc, thêm một cái đuôi cong. */
function trace(ctx: Context, { radius, tail = 0 }: BoxStyle, x: number, y: number, width: number, height: number) {
  const left = x + tail;
  const bottom = y + height;
  ctx.beginPath();
  ctx.roundRect(left, y, width - tail, height, [radius, radius, radius, tail ? 0 : radius]);
  if (!tail) return;
  ctx.moveTo(left + 1, bottom - tail * 1.5);
  ctx.lineTo(left + 1, bottom);
  ctx.lineTo(x, bottom);
  ctx.quadraticCurveTo(left, bottom, left, bottom - tail * 1.5);
  ctx.closePath();
}

/** Cách thẳng: mỗi khung tự làm mờ bóng của nó. */
export function drawBox(ctx: Context, style: BoxStyle, x: number, y: number, width: number, height: number) {
  ctx.save();
  ctx.fillStyle = style.color;
  ctx.shadowColor = style.shadowColor;
  ctx.shadowBlur = style.shadowBlur;
  ctx.shadowOffsetY = style.shadowOffsetY;
  trace(ctx, style, x, y, width, height);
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
    // góc phải chứa hết những gì không được kéo giãn: phần bo tròn, cái đuôi, và phần bóng ăn vào trong
    this.corner = this.margin + Math.ceil(Math.max(style.radius, (style.tail ?? 0) * 1.5, style.shadowBlur) + (style.tail ?? 0));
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
    const size = corner * 2 + 2;
    // [chỗ trong ảnh, dài trong ảnh, chỗ trên màn hình, dài trên màn hình] cho ba khúc của mỗi trục
    const cuts = (start: number, length: number) => {
      const from = start - margin;
      const total = length + 2 * margin;
      // khung nhỏ hơn hai góc cộng lại thì cắt bớt góc, chứ không để hai góc chồng lên nhau: bóng vẽ hai lần thành vệt đậm
      const first = Math.min(corner, Math.floor(total / 2));
      const last = Math.min(corner, total - first);
      return [
        [0, first, from, first],
        [corner, 2, from + first, total - first - last],
        [size - last, last, from + total - last, last],
      ];
    };
    for (const [sy, sh, dy, dh] of cuts(y, height)) {
      for (const [sx, sw, dx, dw] of cuts(x, width)) {
        if (dw > 0 && dh > 0) ctx.drawImage(image, sx * scale, sy * scale, sw * scale, sh * scale, dx, dy, dw, dh);
      }
    }
  }
}
