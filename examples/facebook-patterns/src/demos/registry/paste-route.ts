import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'paste-route',
  title: 'Dán vào trình soạn thảo đi đường nào',
  desc: 'File, HTML, clipboard nội bộ hay chữ thường: cây quyết định của Draft.js',
  order: 228,
  load: () => import('../PasteRouteDemo'),
} satisfies DemoRegistration;
