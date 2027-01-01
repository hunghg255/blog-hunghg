import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-file-reference',
  title: 'Telegram #50: Vé tải file hết hạn',
  desc: 'Nhớ nơi đã thấy file để xin vé mới khi vé cũ hết hạn',
  order: 150,
  load: () => import('../TgFileReferenceDemo'),
} satisfies DemoRegistration;
