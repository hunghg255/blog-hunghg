import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'quiet-links',
  title: 'Giấu địa chỉ khi rê chuột',
  desc: 'Cất href khi chuột ở trên link, trả lại khi người dùng muốn hành vi của trình duyệt',
  order: 204,
  load: () => import('../QuietLinksDemo'),
} satisfies DemoRegistration;
