import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-decay-rating',
  title: 'Telegram #56: Điểm số tự phai',
  desc: 'Xếp hạng người hay nhắn dạo gần đây, không cần quét lại mỗi ngày',
  order: 156,
  load: () => import('../TgDecayRatingDemo'),
} satisfies DemoRegistration;
