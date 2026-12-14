import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'composer-draft-resume',
  title: 'Đóng ô soạn bài rồi mở lại vẫn còn tệp đang tải',
  desc: 'Nháp đưa tệp tải dở về trạng thái mới để tải lại, giữ id và kiểu tệp, bỏ tệp kéo vào trùng',
  order: 318,
  load: () => import('../ComposerDraftDemo'),
} satisfies DemoRegistration;
