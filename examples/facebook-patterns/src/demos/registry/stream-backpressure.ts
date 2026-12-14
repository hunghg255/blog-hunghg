import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'stream-backpressure',
  title: 'Áp lực ngược khi ghi stream',
  desc: 'highWaterMark, desiredSize, ready và một lần ghi mỗi lúc: chờ ready thì hàng đợi không phình',
  order: 161,
  load: () => import('../StreamBackpressureDemo'),
} satisfies DemoRegistration;
