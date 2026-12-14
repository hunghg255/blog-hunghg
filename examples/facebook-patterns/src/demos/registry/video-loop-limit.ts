import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'video-loop-limit',
  title: 'Video tự lặp có giới hạn',
  desc: 'Đếm số lần phát và cờ đang lặp phải khớp với việc thật',
  order: 279,
  load: () => import('../VideoLoopDemo'),
} satisfies DemoRegistration;
