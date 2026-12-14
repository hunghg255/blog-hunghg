import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'thread-search',
  title: 'Tìm trong cuộc trò chuyện',
  desc: 'Bước qua kết quả có tải thêm, cửa sổ ngữ cảnh xin dư một tin để biết còn nữa',
  order: 244,
  load: () => import('../ThreadSearchDemo'),
} satisfies DemoRegistration;
