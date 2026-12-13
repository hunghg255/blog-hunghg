import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'xd-arbiter',
  title: 'Cầu postMessage có bản giả chạy sớm',
  desc: 'Cất lời gọi trước khi module tải, phát lại, hàng đợi RPC',
  order: 221,
  load: () => import('../XdArbiterDemo'),
} satisfies DemoRegistration;
