import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'stored-state',
  title: 'State lưu localStorage',
  desc: 'Đổi khoá phải đọc lại, đầy bộ nhớ đừng xoá hết',
  order: 277,
  load: () => import('../StoredStateDemo'),
} satisfies DemoRegistration;
