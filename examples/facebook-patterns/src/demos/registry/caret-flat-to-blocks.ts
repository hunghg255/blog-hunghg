import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'caret-flat-to-blocks',
  title: 'Giữ con trỏ khi đổi ô nhập thường sang trình soạn thảo khối',
  desc: 'Cộng độ dài khối mà quên ký tự xuống dòng: lệch một ký tự mỗi dòng, con trỏ ở cuối thì về đầu',
  order: 313,
  load: () => import('../CaretBlocksDemo'),
} satisfies DemoRegistration;
