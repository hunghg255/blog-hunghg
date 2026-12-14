import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'pagelet-destroy-tree',
  title: 'Huỷ một vùng trang kéo theo mọi vùng bên trong',
  desc: 'Bản gốc hỏi DOM lúc huỷ nên vùng đã portal ra ngoài bị sót, và một hàm dọn lỗi chặn mọi hàm sau',
  order: 314,
  load: () => import('../PageletTreeDemo'),
} satisfies DemoRegistration;
