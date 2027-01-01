import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-peer-lock',
  title: 'Telegram #34: Biết tab kia đã chết mà không cần ping',
  desc: 'Web Locks báo tab kia đã đóng hoặc sập',
  order: 134,
  load: () => import('../TgPeerLockDemo'),
} satisfies DemoRegistration;
