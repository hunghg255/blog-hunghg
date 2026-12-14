import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'async-dom',
  title: 'Lệnh DOM từ server',
  desc: 'Danh sách lệnh, phần tử gốc, bỏ eval, lệnh lỗi không chặn lệnh sau',
  order: 268,
  load: () => import('../AsyncDomDemo'),
} satisfies DemoRegistration;
