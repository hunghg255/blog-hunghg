import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'rekey-tree',
  title: 'Đổi khoá cả cây block khi dán',
  desc: 'Khoá mới cho mọi block, sửa liên kết cha con anh em, cắt liên kết ra ngoài, nối các gốc',
  order: 207,
  load: () => import('../RekeyTreeDemo'),
} satisfies DemoRegistration;
