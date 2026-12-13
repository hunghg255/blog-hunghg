import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'period-format',
  title: 'Định dạng ngày theo khoảng thời gian',
  desc: 'Hôm nay, hôm qua, tuần này, năm nay mỗi khoảng một định dạng kiểu PHP, bắt lỗi nhầm mili giây',
  order: 175,
  load: () => import('../PeriodFormatDemo'),
} satisfies DemoRegistration;
