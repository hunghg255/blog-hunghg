import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'deferred-subscription',
  title: 'Đăng ký realtime trả handle ngay',
  desc: 'Subscribe trước khi kết nối xong, huỷ sớm vẫn đúng, chặn tin sau khi huỷ và chọn đường truyền theo chủ đề',
  order: 162,
  load: () => import('../DeferredSubscriptionDemo'),
} satisfies DemoRegistration;
