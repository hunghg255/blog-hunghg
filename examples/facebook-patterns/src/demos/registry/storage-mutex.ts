import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'storage-mutex',
  title: 'Khoá giữa các tab bằng localStorage',
  desc: 'Ghi pageID:hạn, đợi một nhịp rồi đọc lại; mô phỏng hai tab cùng tưởng mình giữ khoá; so với Web Locks API',
  order: 120,
  load: () => import('../StorageMutexDemo'),
} satisfies DemoRegistration;
