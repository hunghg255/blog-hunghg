import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'store-coalesce-recalc',
  title: 'Nghe nhiều store, tính lại một lần mỗi lượt',
  desc: 'Gom mọi lần báo đổi về một lần hẹn, nhưng bản gốc không huỷ hẹn khi gỡ và luôn đẩy state dù kết quả y như cũ',
  order: 316,
  load: () => import('../StoreCoalesceDemo'),
} satisfies DemoRegistration;
