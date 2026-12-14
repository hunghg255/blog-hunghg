import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'chunk-timeout',
  title: 'Timeout theo tốc độ khi gửi từng phần',
  desc: 'Timeout tính từ tốc độ phần trước, timeout thì chia đôi phần và gửi lại',
  order: 250,
  load: () => import('../ChunkTimeoutDemo'),
} satisfies DemoRegistration;
