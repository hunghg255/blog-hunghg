import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'fetch-fallback-chain',
  title: 'Chuỗi dự phòng tải trước, cache, mạng',
  desc: 'Nguồn sau chỉ chạy khi nguồn trước rỗng; mutation xoá cache',
  order: 238,
  load: () => import('../FetchChainDemo'),
} satisfies DemoRegistration;
