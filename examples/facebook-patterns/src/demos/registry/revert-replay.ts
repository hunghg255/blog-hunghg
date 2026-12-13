import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'revert-replay',
  title: 'Store quay về bản cũ và phát lại action',
  desc: 'Action chỉ gọi store nghe nó, store phụ thuộc chạy theo, xem lại bản cũ thì action mới xếp hàng',
  order: 183,
  load: () => import('../RevertReplayDemo'),
} satisfies DemoRegistration;
