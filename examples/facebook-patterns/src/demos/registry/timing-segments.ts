import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'timing-segments',
  title: 'Cây đoạn thời gian từ Resource Timing',
  desc: 'Mốc phẳng thành thác nước, mốc vắng làm đổi mốc liền kề',
  order: 223,
  load: () => import('../TimingSegmentsDemo'),
} satisfies DemoRegistration;
