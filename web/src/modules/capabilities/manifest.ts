/**
 * capabilities 平台·能力组 manifests — IA group 7/8 (PRD §3 rows 15-18).
 * skills/tools/models 的 reuse loader 指向真实挂载的 console pane 组件
 * （./panes 的 CapSkillsPane / CapToolsPane / CapModelsPane，即 App.tsx live
 * slot 渲染的那三个）；channels 仍是 planned 占位。models is an roView
 * denied target (§7) — handled shell-side, not here.
 */
import type { ModuleManifest } from '../../shell/registry';

const manifest: ModuleManifest = {
  module: 'capabilities',
  tabs: [
    {
      id: 'skills',
      label: '技能',
      route: '#/capabilities',
      kind: 'reuse',
      group: 'capabilities',
      icon: 'Sparkles',
      reuse: () => import('./panes').then((m) => ({ default: m.CapSkillsPane })),
      dataSource: '技能列表与技能详情接口',
    },
    {
      id: 'tools',
      label: '工具与 MCP',
      route: '#/capabilities?tab=tools',
      kind: 'reuse',
      group: 'capabilities',
      icon: 'Wrench',
      reuse: () => import('./panes').then((m) => ({ default: m.CapToolsPane })),
      dataSource: '工具与 MCP 服务（上游原生页面）',
    },
    {
      id: 'models',
      label: '模型与单价',
      route: '#/capabilities?tab=models',
      kind: 'reuse',
      group: 'capabilities',
      icon: 'Cpu',
      reuse: () => import('./panes').then((m) => ({ default: m.CapModelsPane })),
      dataSource: '模型选项与单价（金额以计费台账为准）',
    },
    {
      id: 'channels',
      label: '平台接入',
      route: '#/capabilities?tab=channels',
      kind: 'planned',
      group: 'capabilities',
      icon: 'Radio',
      dataSource: '平台接入（上游原生页面）',
    },
  ],
};

export default manifest;
