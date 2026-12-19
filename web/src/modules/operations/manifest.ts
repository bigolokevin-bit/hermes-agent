/**
 * operations 运行与发布 — wave-4B 六入口补齐（Oracle §2）。
 * 三块面板复用既有实现：运行记录 = modules/runs，运行分析 = modules/metrics，
 * 发布记录 = approvals 的 ReleaseSurface。manifest 只做数据登记，页面由
 * App.tsx 的 OperationsAwareTabs 组装。
 */
import type { ModuleManifest } from '../../shell/registry';

const manifest: ModuleManifest = {
  module: 'operations',
  tabs: [
    {
      id: 'runs',
      label: '运行记录',
      route: '#/operations',
      kind: 'reuse',
      group: 'work',
      icon: 'Activity',
      reuse: () => import('../runs/RunsModulePage').then((m) => ({ default: m.RunsModulePage })),
      dataSource: '运行记录、运行详情与运行事件接口',
    },
    {
      id: 'analytics',
      label: '运行分析',
      route: '#/operations?tab=analytics',
      kind: 'reuse',
      group: 'work',
      icon: 'BarChart3',
      reuse: () => import('../metrics/MetricsModulePage').then((m) => ({ default: m.MetricsModulePage })),
      dataSource: '运行统计与用量/成本账本（沿用 metrics 数据源）',
    },
    {
      id: 'releases',
      label: '发布记录',
      route: '#/operations?tab=releases',
      kind: 'reuse',
      group: 'work',
      icon: 'Rocket',
      reuse: () => import('../approvals/ReleaseSurface').then((m) => ({ default: m.ReleaseSurface })),
      dataSource: '发布候选/生效/上一有效版本与回滚证据（沿用发布面数据源，未接项照实标）',
    },
  ],
};
export default manifest;
