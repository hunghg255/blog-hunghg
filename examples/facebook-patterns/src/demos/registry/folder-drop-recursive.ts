import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'folder-drop-recursive',
  title: 'Thả cả thư mục vào trang',
  desc: 'readEntries theo lô, giữ đường dẫn, tệp lỗi không làm treo cả lần thả',
  order: 302,
  load: () => import('../FolderDropDemo'),
} satisfies DemoRegistration;
