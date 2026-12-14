import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'fit-to-height',
  title: 'Chia chỗ danh sách theo chiều cao màn hình',
  desc: 'Hai danh sách trong thanh bên cố định, mỗi danh sách 1 tới 5 mục, không đủ thì tự cuộn',
  order: 180,
  load: () => import('../FitToHeightDemo'),
} satisfies DemoRegistration;
