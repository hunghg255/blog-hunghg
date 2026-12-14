import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'dayparts',
  title: 'Lịch chạy theo giờ trong tuần',
  desc: 'Gộp khoảng trong từng ngày rồi gom các ngày có cùng khoảng',
  order: 214,
  load: () => import('../DaypartsDemo'),
} satisfies DemoRegistration;
