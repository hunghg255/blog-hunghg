import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tracking-nodes',
  title: 'Mã đường dẫn theo dõi',
  desc: 'Mỗi nút giao diện thành 1 đến 4 ký tự ASCII, ghép thành chuỗi và giải ngược',
  order: 194,
  load: () => import('../TrackingNodesDemo'),
} satisfies DemoRegistration;
