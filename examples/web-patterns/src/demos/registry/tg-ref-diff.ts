import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-ref-diff',
  title: 'Telegram #32: Năm nghìn chat, một tin mới, chỉ xét lại một',
  desc: 'Cập nhật thư mục chat bằng so tham chiếu',
  order: 132,
  load: () => import('../TgRefDiffDemo'),
} satisfies DemoRegistration;
