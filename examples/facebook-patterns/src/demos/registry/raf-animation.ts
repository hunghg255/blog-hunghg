import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'raf-animation',
  title: 'Chuỗi hoạt ảnh không bị trôi',
  desc: 'Hẹn giờ kết thúc khi tab ẩn, bù độ trễ cho chuỗi nối nhau, cuộn tay giành quyền',
  order: 188,
  load: () => import('../RafAnimationDemo'),
} satisfies DemoRegistration;
