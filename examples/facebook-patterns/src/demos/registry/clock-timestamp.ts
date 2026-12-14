import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'clock-timestamp',
  title: 'Ô nhập mốc thời gian',
  desc: 'Kiểm từng phím, chuẩn hoá khi rời ô',
  order: 276,
  load: () => import('../ClockTimestampDemo'),
} satisfies DemoRegistration;
