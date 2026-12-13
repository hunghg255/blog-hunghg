import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'log-compression-snappy',
  title: 'Nén log: Snappy bằng JS và CompressionStream',
  desc: 'Snappy literal/copy, deflate qua CompressionStream, chỉ giữ bản nén nếu nhỏ hơn, trace thời gian delta, hàm nén trả null khi có ký tự ngoài ASCII',
  order: 107,
  load: () => import('../LogCompressionDemo'),
} satisfies DemoRegistration;
