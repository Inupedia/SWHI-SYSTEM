# AF-S14 · 验证记录

2026-12-12，Windows + WSL Ubuntu，Node 24 隔离 Runner。

| 项目 | 状态 | 证据 |
| --- | --- | --- |
| Runner TypeScript 编译 | PASS | 基于现有本地依赖离线编译全部 Runner 源码 |
| Runner 单元与隔离测试 | PASS | 容器断网并挂载只读浏览器卷，node --test 50/50，无跳过。调度单元测试替代模型调用，仅验证调度行为。 |
| 用量摘要 | PASS | 合成失败记录验证失败状态保留、缺失费用为 null |
| 本地部署 | PASS | 切换前 activeJobs 为 0，镜像 2123b1fe17c9，Docker healthy，3010 和 3004 就绪接口 HTTP 200，沙箱可达 |
| pnpm check:boundaries | FAIL | Files 的 BIM、CAD 与 System 的登录、锁屏共四个文件含硬编码颜色 |
| pnpm lint | PASS | Gantt 的 useMemo 依赖有一条警告 |
| pnpm typecheck | PASS | 27 个任务 |
| pnpm test | FAIL | file-api 的 NAS 测试临时目录清理报 ENOTEMPTY |
| pnpm build | PASS | 18 个任务 |
| pnpm test:e2e | BLOCKED | CI 模式下 3001 已有本地服务，未复用生产数据执行测试 |
| 九类真实模型对照 | NOT RUN | 仅完成九类路由测试，尚无实际成本、质量和耗时对照 |
