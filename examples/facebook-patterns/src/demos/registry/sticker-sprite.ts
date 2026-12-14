import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'sticker-sprite',
  title: 'Sticker động bằng sprite sheet',
  desc: 'Ảnh tĩnh trước, tải sprite khi cần, chỉ dừng ở frame 0, sprite padded chống lem viền, dò WebP động bằng ảnh 1px',
  order: 110,
  load: () => import('../StickerSpriteDemo'),
} satisfies DemoRegistration;
