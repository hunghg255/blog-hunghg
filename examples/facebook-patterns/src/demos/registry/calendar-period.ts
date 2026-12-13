import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'calendar-period',
  title: 'Khoảng cách theo năm, tháng, ngày',
  desc: 'Cộng tháng kẹp cuối tháng, đếm tháng không vượt ngày cuối, tách tham lam',
  order: 186,
  load: () => import('../CalendarPeriodDemo'),
} satisfies DemoRegistration;
