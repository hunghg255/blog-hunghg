import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'encrypted-image',
  title: 'Ảnh mã hoá trên CDN',
  desc: 'Khoá đi trong URL, bị bỏ trước khi tải; giải mã AES-GCM bằng Web Crypto rồi hiện ảnh',
  order: 197,
  load: () => import('../EncryptedImageDemo'),
} satisfies DemoRegistration;
