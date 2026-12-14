import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'time-of-day',
  title: 'Giờ trong ngày',
  desc: 'Cộng trừ vòng qua nửa đêm, khoảng vắt qua nửa đêm, múi giờ',
  order: 215,
  load: () => import('../TimeOfDayDemo'),
} satisfies DemoRegistration;
