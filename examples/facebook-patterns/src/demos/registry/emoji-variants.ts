import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'emoji-variants',
  title: 'Màu da và giới tính emoji',
  desc: 'Thao tác trên mảng code point: FE0F, màu da, ZWJ + ♀/♂; thứ tự áp dụng làm sai chuỗi',
  order: 121,
  load: () => import('../EmojiVariantsDemo'),
} satisfies DemoRegistration;
