import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'card-expiry-input',
  title: 'Ô hạn dùng thẻ MM/YY',
  desc: 'Tự thêm dấu gạch nhưng vẫn xoá được, tháng 13 không lọt',
  order: 292,
  load: () => import('../CardExpiryDemo'),
} satisfies DemoRegistration;
