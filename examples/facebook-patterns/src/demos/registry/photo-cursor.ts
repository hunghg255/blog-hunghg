import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'photo-cursor',
  title: 'Lật ảnh trên cửa sổ đã tải',
  desc: 'Tải trước 4 ảnh theo hướng lật, xin thêm khi vượt cửa sổ',
  order: 217,
  load: () => import('../PhotoCursorDemo'),
} satisfies DemoRegistration;
