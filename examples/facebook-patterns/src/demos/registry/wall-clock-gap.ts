import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'wall-clock-gap',
  title: 'Giờ địa phương rơi vào khoảng hụt DST',
  desc: 'Đổi giờ treo tường sang thời điểm: khoảng hụt, khoảng trùng và bốn cách chọn',
  order: 224,
  load: () => import('../WallClockGapDemo'),
} satisfies DemoRegistration;
