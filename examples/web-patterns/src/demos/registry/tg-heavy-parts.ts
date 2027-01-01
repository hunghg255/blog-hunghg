import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-heavy-parts',
  title: 'Telegram #81: Thả ảnh đã giải mã ở xa',
  desc: 'Giữ dòng, bỏ phần nặng ngoài hai màn hình',
  order: 181,
  load: () => import('../TgHeavyPartsDemo'),
} satisfies DemoRegistration;
