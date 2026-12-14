import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'duration-average-month',
  title: 'Thời lượng không dùng tháng trung bình',
  desc: '365 ngày không thành 11 tháng 30 ngày, không thừa dấu cách',
  order: 285,
  load: () => import('../DurationFormatDemo'),
} satisfies DemoRegistration;
