import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'persisted-queue',
  title: 'Hàng đợi lưu khi tab ẩn',
  desc: 'RAM khi tab hiện, localStorage khi tab ẩn; gom key của tab đã chết; lỗi nối con trỏ ở bản gốc',
  order: 123,
  load: () => import('../PersistedQueueDemo'),
} satisfies DemoRegistration;
