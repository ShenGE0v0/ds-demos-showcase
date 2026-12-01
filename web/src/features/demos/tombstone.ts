import type { DemoDetail } from '@/api';

/**
 * 墓碑判定看**状态**，不看标题是否为空。
 *
 * 曾经的写法是「标题为 null 就是墓碑」，那是把「服务端留空某个字段」当成了协议的一部分。
 * 现在墓碑保留标题（`docs/实体域数据结构设计.md` §5.0 的墓碑行列了「slug / 标题 /
 * 下架时间 / 说明」），所以必须按状态判——否则下架的作品会被当成正常作品渲染，
 * 页面里会出现「有标题、无内容」的半截状态。
 */
export function isTombstone(demo: Pick<DemoDetail, 'lifecycleState'>): boolean {
  return demo.lifecycleState === 'archived' || demo.lifecycleState === 'removed';
}
