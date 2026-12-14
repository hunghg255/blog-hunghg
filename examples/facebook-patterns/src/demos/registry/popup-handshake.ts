import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'popup-handshake',
  title: 'Bắt tay cửa sổ cuộc gọi bằng nonce',
  desc: 'Hai nonce xoay vòng, kiểm origin, hàng chờ tín hiệu phát lại khi cửa sổ mở xong',
  order: 245,
  load: () => import('../PopupHandshakeDemo'),
} satisfies DemoRegistration;
