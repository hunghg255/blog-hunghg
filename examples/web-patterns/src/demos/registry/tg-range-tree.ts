import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-range-tree',
  title: 'Telegram #73: Kéo vùng chọn trên triệu điểm',
  desc: 'Min, max của một khoảng bất kỳ trong vài phần triệu giây',
  order: 173,
  load: () => import('../TgRangeTreeDemo'),
} satisfies DemoRegistration;
