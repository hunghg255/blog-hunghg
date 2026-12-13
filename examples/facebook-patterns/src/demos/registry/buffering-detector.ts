import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'buffering-detector',
  title: 'Phát hiện buffer',
  desc: 'Máy trạng thái ba trạng thái, hai ngưỡng buffer, không tin sự kiện waiting của trình duyệt',
  order: 129,
  load: () => import('../BufferingDetectorDemo'),
} satisfies DemoRegistration;
