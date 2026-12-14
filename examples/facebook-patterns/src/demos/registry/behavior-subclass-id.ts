import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'behavior-subclass-id',
  title: 'Bật tắt hành vi gắn thêm theo lớp',
  desc: 'Đóng dấu id lên lớp làm lớp con đọc nhầm id của lớp cha, nên bật lớp con sau lớp cha không có tác dụng',
  order: 315,
  load: () => import('../BehaviorsDemo'),
} satisfies DemoRegistration;
