import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'shop-time-label',
  title: 'Giờ hẹn theo múi giờ của tiệm',
  desc: 'Ngày và giờ cùng một múi, so độ lệch thay vì tên viết tắt',
  order: 291,
  load: () => import('../ShopTimeLabelDemo'),
} satisfies DemoRegistration;
