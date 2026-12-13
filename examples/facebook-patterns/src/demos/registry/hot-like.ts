import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'hot-like',
  title: 'Hot Like: nhấn giữ để Like to hơn',
  desc: 'Kích cỡ tính từ thời gian giữ, không từ animation; giữ đủ 3s thì nổ, kéo ra ngoài thì huỷ, Enter gửi ngay',
  order: 111,
  load: () => import('../HotLikeDemo'),
} satisfies DemoRegistration;
