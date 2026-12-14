import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'emoji-search',
  title: 'Tìm emoji theo từ đồng nghĩa',
  desc: 'Chỉ mục có hậu tố an toàn, xếp hạng gợi ý, gần đây và nạp danh mục',
  order: 253,
  load: () => import('../EmojiSearchDemo'),
} satisfies DemoRegistration;
