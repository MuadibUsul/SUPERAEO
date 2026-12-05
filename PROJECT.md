# CIP 项目总记录

> 单一开发记录。2026-09-18 由多份开发过程文档合并而成，被合并的文档已删除。
> 基线：`master` @ `1f42d73`（PR #18）· 本文所有数字均为实测值
>
> 本文保留该基线的架构记录和后续事件。当前应用入口、权限和证据边界见 [路由地图](docs/architecture/route-map.md)。界面规范及浏览器验证见 [设计系统](docs/design-system.md)。
>
> **被合并并删除的文件**（内容已并入本文，详细原文可从 git 历史取回）：
> `AEOSTRU.md`、`P01.md`、`PLANS.md`、`plan06171210.md`、`dcdyyxy.md`、`2609141837.md`、
> `docs/2026-05-21-1323-system-state-snapshot.md`、`docs/project-snapshot-architecture-experience-audit-2026-05-21.md`
>
> 取回方式：`git log --diff-filter=D --name-only` 找到删除提交，再 `git show <删除提交>^:<路径>`。

---

## 1. 项目标识

| 项 | 值 |
|---|---|
| 产品名 | **Cognition Intelligence Platform (CIP)** |
| 包名 / 版本 | `aeo-platform` / `0.1.0`（private） |
| 本地路径 | `E:\Codes\AEO` |
| 远端 | `https://github.com/MuadibUsul/SUPERAEO.git`（`origin/master`） |
| 当前提交 | `1f42d73` — Merge PR #18 |
| 规模 | 120 个提交 · 420 个受控文件 · `src/` 约 39,575 行 |
| 技术栈 | Next.js 16.2.6（App Router）+ React 19.2.4 + TypeScript 5 · PostgreSQL + Prisma 7 · Redis + BullMQ 5 |
| 国际化 | 自研（非 `next-intl`），`zh-CN`（默认）/ `en` |

**产品定位**：面向"AI 答案可见性"的认知审计平台。向主流模型发送采样问题，观察品牌/实体在回答中的被提及率、推荐份额、引用率与语义位置；产出语义星云、长尾机会、问题版图；再以 treatment/control 对照实验加双重差分证明内容干预的真实效果。双端：客户工作台 `/:locale/app` + 运营商控制台 `/:locale/admin`。

**产品边界（不可越界）**：只观察采样得到的 AI 答案，**不得**声称能访问隐藏的模型权重、私有记忆或模型内部状态；面向客户的措辞不得暗示可操纵排名或直接控制 AI 回答。原始模型响应与原始提示输出必须留存以备审计。

---

## 2. 代码规模实测

| 维度 | 数量 |
|---|---|
| `src/app`（页面 + 路由） | 116 文件 —— 15 个 admin 页 / 18 个项目页 / 25 个其它 |
| `src/app/api` 路由文件 | 59 |
| `src/components` | 56 文件（13 个目录） |
| `src/server` | 163 文件（38 个目录） |
| `src/i18n` / `src/lib` | 4 / 2 |
| Prisma 模型 / 枚举 | **60 / 53**（schema 1859 行） |
| 迁移 | 17 |
| 测试文件 | 46（`*.test.ts`，与源文件同目录） |
| `src/server/semantic-nebula` | 29 文件 |
| `src/components/semantic-intelligence` | 14 文件 |

---

## 3. 架构

### 3.1 分层

| 层 | 位置 | 职责 |
|---|---|---|
| 页面层 | `src/app/[locale]/**/page.tsx` | Server Component **直接读服务层/Prisma**，不经过 HTTP |
| API 层 | `src/app/api/**/route.ts` | 鉴权 → zod 校验 → 服务层 → JSON；57/59 走 `withApiTrace` |
| 服务层 | `src/server/**` | 全部业务逻辑，被 API 与 worker 共用 |
| 数据层 | `src/server/db.ts` | `getPrisma()` 单例、`DataState<T>` 降级态 |
| 异步层 | `scripts/worker.ts` | BullMQ 消费者、Redis 心跳、陈旧任务对账 |
| 可观测 | `src/server/observability/**` | trace、事件落库、错误归一化、日志脱敏 |

**Next.js 即全栈**：没有独立后端进程。worker 是唯一额外常驻进程，与 web 共享同一份服务层代码。

**关键约定**：页面不走 HTTP（Server Component 直接读库）；`/api` 主要服务浏览器端的**变更与轮询**，以及免鉴权的公开验证端点。前端**没有数据请求库也没有 fetch 封装**，组件内联 `fetch()` 后整页 reload（`src/lib/client/reload.ts` 是全项目唯一的客户端工具）。

### 3.2 运行时拓扑（生产）

```
浏览器 ──HTTPS──▶ Caddy（宿主已有容器，占 80/443）
                        │ 外部 docker 网络 `web`
                   aeo-app（Next.js，mem_limit 1g）
                        │ 内部网络 aeo_internal
        ┌──────────┬────┴────┬──────────────┬─────────────────┐
     postgres    redis    worker       object-storage   migrate /
      16-alpine  7-alpine  (BullMQ)     (rustfs,digest    object-storage-init
      512m        128m      2560m       固定)             （一次性容器）
```

- 栈定义：`deploy/docker-compose.shared.yml`（共享 VPS，Caddy 由宿主管理）；另有 `deploy/docker-compose.yml` 单机变体。
- worker 内存专门调大：`NODE_OPTIONS=--max-old-space-size=2048`、`mem_limit: 2560m`。注释记录了 2026-09-13 事故：768m 时堆触顶、审计中途死亡，BullMQ stalled 重投递导致整轮（含采样）重跑。
- worker 的容器 healthcheck **被显式禁用**，存活由 Redis 心跳判定；CI 有一条校验在防"worker 继承 web healthcheck"这个回归。
- 只有 Caddy 发布端口；postgres / redis / 对象存储只在内部网络。

### 3.3 异步与队列

`QUEUE_NAMES` 声明 **5 个**，worker 只消费 **2 个**：

| 队列 | 状态 |
|---|---|
| `sampling.run` | worker 消费 |
| `semantic.intelligence` | worker 消费（承载 `full_diagnosis` / `brand_probe_run` / `semantic_nebula_build` / `long_tail_opportunity_generation` / `question_territory_build`） |
| `response.analyze`、`entity.graph.build`、`report.generate` | 仅声明，无消费者 |

**可靠性机制**：心跳 `cip:worker:heartbeat`（10s 写、TTL 30s）→ `/admin/system` 展示存活与队列深度；启动时对账超过 30 分钟的 `running` 任务（回查 BullMQ 真实状态，回退 `queued` 或标 `failed`）；`NON_RETRYABLE_PROVIDER_ERROR:` 前缀抛 `UnrecoverableError` 避免无意义重试；SIGTERM/SIGINT 优雅停机。

### 3.4 完整路径地图

```
E:\Codes\AEO
├── README.md                      项目门面（能力、环境变量、种子账号、runbook 入口）
├── AGENTS.md / CLAUDE.md          编码代理指令（AGENTS.md 含 Next.js 16 提示：改动前先读 node_modules/next/dist/docs/）
├── PROJECT.md                     ★ 本文件
├── package.json / tsconfig.json / next.config.ts / prisma.config.ts
├── eslint.config.mjs / postcss.config.mjs / components.json
├── .env.example / .env.production.example / .dockerignore / .gitignore
│
├── src/
│   ├── app/
│   │   ├── [locale]/               官网 + 工作台 + 控制台（见下）
│   │   ├── api/                    59 个 route.ts
│   │   └── verify/[token]/page.tsx 公开报告验证页
│   ├── components/
│   │   ├── semantic-intelligence/  ★ 星云渲染（14 文件，见 §4.2）
│   │   ├── admin/ (6)  project/ (7)  layout/ (5)  marketing/ (2)  workflow/ (2)
│   │   ├── auth/ (2)  ui/ (13)  diagnosis/ (1)  dashboard/ (1)  proof/ (1)  report/ (1)  brand/ (1)
│   ├── server/                     38 个模块，见 §4
│   ├── i18n/                       config.ts / dictionaries.ts（单文件双语词典）/ proof-copy.ts / cognition-brief.ts
│   └── lib/                        utils.ts（cn）+ client/reload.ts
│
├── prisma/                         schema.prisma · migrations/ (17) · seed.ts · seed-demo.ts
├── scripts/ (14)                   worker.ts（唯一常驻）· check-trust-readiness · check-worker-readiness
│                                   validate-local · cleanup-retention · ensure-object-storage · probe-run-load-sim
│                                   audit/repair-latest-semantic-analysis · setup-provider-routing · test-providers
│                                   check-api-trace · scan-ui · verify-design.mjs
├── deploy/                         docker-compose.shared.yml（生产）· docker-compose.yml · Dockerfile · Caddyfile · backup.sh
├── docs/
│   ├── architecture/               route-map · data-object-map · entity-type-design · brand-only-coupling-map
│   ├── runbooks/                   production-deploy · deployment-readiness · local-validation
│   ├── incidents/                  2026-09-13-semantic-sampling-retry-loop.md
│   └── design-system.md
└── .github/workflows/deploy.yml    CI：validate + deploy
```

`/:locale/` 下的页面分布：官网（product / pricing / use-cases / methodology / security / privacy / changelog / benchmarks / case-studies / start / login / signup）· 客户工作台 `app/projects/[projectId]/`（dashboard、runs、evidence、semantic-nebula、semantic-coverage、alerts、opportunities、question-territory、proof、reports、keywords、queries、competitors、entity、settings）· 控制台 `admin/`（ai-providers、models、prompts、routing、users、organizations、projects、queues、system、logs、usage、audit-logs）。

---

## 4. 核心业务流程

### 4.1 全量诊断六阶段（`runFullDiagnosis`）

```
DIAGNOSIS_UNDERSTANDING_ENTITY      确保 ProjectSubject；关键词不足 20 则生成
DIAGNOSIS_BUILDING_QUESTION_MAP     问题不足 10 则生成买家问题（24–36 条）
DIAGNOSIS_SAMPLING_AI_ANSWERS       建 baseline SamplingRun → executeSamplingRun
DIAGNOSIS_MAPPING_SEMANTIC_FIELD    构建语义星云快照（6 个 scope）
DIAGNOSIS_FINDING_OPPORTUNITIES      长尾机会 + 问题版图快照
DIAGNOSIS_BUILDING_EVIDENCE_REPORT  生成 AI 认知审计报告
```

每阶段经 `updateAnalysisJobStage` 写入 `AnalysisJob.result.stageHistory`，UI 轮询 `/diagnosis/status`（活跃时 2.5s）。**采样可复用**：重试时若该 analysisJob 已有带探针的 run，完成则直接消费，被中断则**在原 run id 上续跑**，避免 OOM 后重跑整轮而重复付费。

### 4.2 语义星云（当前实现，已过 LOD 重构）

六阶段流水线：术语提取（16 种类型）→ 引力打分 → 向量空间（embeddings，可用 `EMBEDDING_API_URL` 覆盖）→ 快照构建（6 个 scope：`OVERALL` / `POSITIVE_NEGATIVE` / `SCENARIO` / `COMPETITOR` / `MISSING` / `RISK`）→ 前端渲染 → 证据懒取。版本常量 `semanticNebulaVersion = "2026-08-14.v3"`。

**节点永不删除**（`semanticNebulaNodePolicy = "all_clusters"`）。真实 OVERALL 快照可达约 2100 节点；资源问题不从截断节点下手，而是页面适配时 `includeExamples: false` + 证据按需取（实测 1701 节点 6.9MB → 586KB）。

**渲染层模块**（`src/components/semantic-intelligence/`）：

| 文件 | 作用 |
|---|---|
| `cognition-universe.tsx` | 手写 2D Canvas 引擎（**非** WebGL、**非** ReactFlow，运行时不跑力导向布局） |
| `universe-adapter.ts` | 存储行 → `UniverseNode`；真实 embeddings 坐标优先，缺失走确定性引力扇区回退 |
| `nebula-visual.ts` | 纯视觉规则（无 DOM，可单测）：半径 sqrt 连续曲线、证据度、总览揭示地板 |
| `semantic-cluster-tree.ts` | 静态空间索引，为大星场提供 LOD 聚类 |
| `nebula-field-renderer.ts` | 簇辉光绘制 |
| `evidence-drawer.tsx` | 证据抽屉 |

**关键常量**：`LOD_ACTIVATION = 220`（超过则进入聚类 LOD）· `LOD_MIN_EXTENT = 0.14` · `MAX_DETAIL_NODES = 320` · `LARGE_NODE_THRESHOLD = 400` · `MAX_LIVE_NODES = 900` · 超阈值时 30fps 上限 · DPR 上限 1.5/1.9 · 自适应质量调节器按实测绘制耗时升降分辨率与节点预算。

**⚠️ 死依赖**：`d3-force` 与 `reactflow` 在 `package.json` 中声明，但 `src/` 下**零引用**（全仓库 grep 验证）。`recharts` 仅 1 处使用（`semantic-coverage-charts.tsx`）。

### 4.3 品牌探针（高吞吐测量引擎）

按 **8 个探针区**（`core_semantics` / `implicit_recommendation` / `competition` / `scenario_fit` / `audience_fit` / `risk_boundary` / `growth_opportunity` / `calibration`）× 语义温度生成探针；微批调度 + 限流 + 动态吞吐/批量/退避。**背压按每分钟令牌速率判定**（累计 `tokensUsedTotal` 配合 `elapsedMs` 推导），而非累计总量——后者会让长任务永久锁死在令牌压力上（已修）。`signal-extractor` 提取 8 类信号；运行模式 demo/standard/max500/max1000 由 `PROBE_*` 控制。

### 4.4 Proof 层与证据信任

- `CognitionExperiment` 拆 treatment/control 双臂 → 波次 baseline/干预/retest → **双重差分**（扣除模型漂移）+ z 检验；另有 AI 可见性时间序列 × 外部业务结果（GA4/CSV/Webhook）的 Pearson 与滞后相关。
- 报告签名：Ed25519（`src/server/evidence/manifest.ts`），`EVIDENCE_METHOD_VERSION = "2026-09-09.evidence.v1"`、`METRIC_METHOD_VERSION = "2026-09-09.metrics.v1"`，分享默认 30 天。
- 免鉴权端点仅两个：`GET /api/public/keys/[kid]`（公钥）与 `GET /api/public/verify/[token]`（限流 60/分，`noindex`）。这两个也是**唯二不带 trace 包装**的路由。

---

## 5. 开发历程与状态

### 5.1 早期 Sprint 路线（2026-06，历史）

曾按 Sprint 推进：S1 脚手架/Prisma/演示用户/项目与竞品管理 → S2 关键词与问题生成 → S3 OpenAI 采样 → S4 答案抽取与指标 → S5 语义星云 → S6 缺口与行动计划 → S7 报告导出与基线上线对比。当时明确"MVP 不引入 Neo4j、企业权限、计费、自动发布"。

**状态**：路线已全部走完并**远超原计划**——实体化（`ProjectSubject`）取代了纯品牌模型、加入了证据信任层与 Proof 因果层、计费与配额也已落地。该路线图仅作历史参考。

### 5.2 全面审计（2026-06-17）· 逐条实测状态

原审计列出 P0–P3 共 17 项。**以下状态为 2026-09-18 实测**，非推测：

| 项 | 内容 | 状态 |
|---|---|---|
| P0-1 | 审计因 worker 未运行而永久 queued | ✅ 已完成 —— 心跳、健康面板、对账、优雅停机均已落地 |
| P0-2 | 启动时无环境变量校验 | ❌ **未做** —— `src/instrumentation.ts` 不存在；缺失/过短的 `ENCRYPTION_KEY` 仍会在运行时才炸 |
| P0-3 | 无 HTTP 安全响应头 | ✅ 已完成 —— HSTS/CSP/X-Frame-Options 等全套在 `next.config.ts` |
| P0-4 | 无限流 / 防爆破 | ⚠️ **部分** —— 登录、注册、公开验证已限流；**昂贵的 AI 端点（`diagnosis/start`、`probe-runs`、`*/generate`）仍无限流** |
| P1-1 | 任务重试幂等性 | ⚠️ **部分** —— `attempts: 2` 仍在；但采样已可复用（完成则消费、中断则续跑），重复付费风险大幅下降 |
| P1-2 | worker 优雅停机 | ✅ 已完成 |
| P1-3 | 探针提示词硬编码中文 | ✅ 已完成（原文档自标 DONE）—— 已按主体语言双语 |
| P1-4 | 迁移来源可复现性 + CI diff 校验 | ❌ **未做** —— CI 中无 `migrate diff` |
| P1-5 | Prisma 客户端 HMR 守卫 / 连接池 | ❌ **未做** —— `src/server/db.ts` 无 `globalThis` 守卫 |
| P1-6 | 配额仅部分强制 | ✅ 已完成 —— `diagnosis/start` 已接入 `reserveDiagnosisAudit` |
| P1-7 | AI 花费无上限 | ⚠️ **部分** —— 提供商级 `monthlyBudget` 已存在；**无按组织的单活跃运行锁** |
| P2-1 | 背压不动态重建批次 | ⚠️ 仍为预建批次（`createBatches`） |
| P2-2 | 编排层测试薄弱 | ⚠️ 有所改善（测试文件 36 → 46，星云/集群树有覆盖）；仍无 mock 提供商的端到端集成测试 |
| P2-3 | 无保留期清理 | ⚠️ **脚本存在但从未被调度** —— `scripts/cleanup-retention.ts` 只是 CLI 包装，未接入 worker 重复任务或外部 cron |
| P2-4 | IORedis 无 error 处理 | ✅ 已完成 |
| P2-5 | CI 构建/类型门禁 | ✅ 已完成 —— `deploy.yml` 跑 generate/validate/tsc/test/lint/build + 容器角色校验 |
| P3-1 | 登录失败日志含明文邮箱 | ❌ **仍在** —— `auth/login/route.ts` 的 TraceEvent metadata 写入 `email` |
| P3-2 | 演示数据与 4 个近重复 DeepSeek 提供商留在库中 | ❌ **仍在**（本地库实测 3 个启用中的 deepseek 提供商） |
| P3-3 | Admin 健康面板汇总 | ✅ 已完成 |

### 5.3 语义星云多尺度重构（已完成）

目标：保留空间感/分类色/模型层切换/原始空间/证据抽屉；消除 PCA 投影的片状挤压与离群点压缩；取消固定 320 个大节点与其余像素点之间的**尺寸断层**；让任意小节点可被靠近、选中、读标签、进证据；5000+ 节点保持稳定帧率且不引入新图形/布局依赖。

五步全部完成（稳健投影、连续节点尺度与动态 LOD、可抵达相机与导航、信息层级与数据清理、验证与发布）。此后又继续做了 LOD 聚类树与填充率优化（`semantic-cluster-tree` / `nebula-field-renderer` / 自适应质量调节器）。

**当时确立的验收标准（仍应作为回归基线）**：

- 相邻权重节点的显示半径连续，不因排名跨越固定阈值而突变。
- 离群节点不得把 90% 以上普通节点压缩在狭窄星带中。
- 任意可见小点最多**两次操作**进入可读详情。
- 缩放围绕指针位置进行；点击聚焦后节点保持在清晰观察区域。
- 优化布局与原始空间都可访问，**视觉优化不得冒充原始向量事实**。
- 分类筛选、全屏、暂停、模型层、证据读取能力不得回退。

### 5.4 事故记录（2026-09-13）

语义采样重试循环烧 token。完整复盘见 `docs/incidents/2026-09-13-semantic-sampling-retry-loop.md`（保留）。后续修复：令牌背压改按每分速率（PR #6）、审计采样加界与成本控制、worker 堆加大。

### 5.5 星云渲染提取为独立工具（2026-09-14）

把渲染层提取为独立项目 `E:\Codes\starcloudtool`（React 组件 → 框架无关的 `NebulaRenderer` 类；证据取数反转为注入回调；工具有自己的输入格式与带版本的导入器；附独立 JSON 查看器）。移植基线 `1f42d73`，48 个测试 + 13 项浏览器冒烟检查通过。

**未决问题**：应用仍保留自己那份渲染拷贝，两份会漂移。接回应用需把工具作为 workspace 包搬进仓库（CI 与 Docker 构建只能用仓库自身上下文，跨仓库 `file:` 依赖会弄坏 validate 和镜像）；另需先统一被 `sed` 改过的文件的行尾（CRLF→LF）。

### 5.6 2026-05-21 体验与架构审计 · 仍开放的主题

该审计的详细文本已删除（见文首取回方式）。其中**明确已被后续工作解决**的是"客户星云视觉不达标"——多尺度重构与 LOD 工作已处理。以下主题**未逐条复核，可能仍开放**：

- Audit Status 面板过于常驻（占据所有项目页）。
- 新建项目向导对四类实体（BRAND/PERSON/WEBSITE/PRODUCT）不够友好。
- Overview 已有结构但不够"人话"。
- Opportunities 缺详情抽屉；Question Territory 仍像技术页；Evidence 体验碎片化。
- Admin Overview 仍是统计卡片而非"运营指挥台"；Admin 偏表格密集；Admin 与 Customer 视觉语言不一致。

---

## 6. 当前开放事项（按优先级 · 2026-10-11 复核更新）

**高**

1. ~~部署工作流的 readiness 校验从未真正执行~~ ✅ 已修复 —— 三处 `docker compose exec` 均已加 `< /dev/null`（deploy.yml）。
2. ~~P0-2 启动环境校验缺失~~ ✅ 已修复 —— 新增 `src/instrumentation.ts`（register 钩子，依据随附文档），校验 DATABASE_URL/ENCRYPTION_KEY≥32/生产 REDIS_URL；生产 fail-fast，开发仅告警。
3. ~~P1-5 Prisma 客户端未做 HMR 守卫~~ ✅ 已修复 —— `db.ts` 改用 `globalThis` 缓存实例。

**中**

4. ~~P0-4 昂贵 AI 端点仍无限流~~ ✅ 已修复 —— `enforceOrgRateLimit`（组织桶）接入 10 个变更端点（diagnosis/start、probe-runs、keywords/queries generate、opportunities、question-territory、semantic-nebula、semantic-coverage、runs 创建/执行），限流常量内联在各路由。
5. **P2-3 保留期清理从未被调度** —— 脚本已加单次 200 对象上限并批量化行删除（`retention.ts`），但仍需接入 worker 重复任务或外部 cron。
6. ~~P3-1 登录失败日志含明文邮箱~~ ✅ 已修复 —— 改存 sha256(`emailHash`)。
7. ~~P1-4 迁移可复现性~~ ✅ 已修复（2026-10-11）—— CI validate 加 postgres service + `migrate diff --from-migrations --exit-code` 漂移门禁；**门禁上线即抓到三处真实漂移并修复**（query_samples 唯一索引缺 model_key 列、cognition_experiments 遗留 DEFAULT、两处索引名/排序声明与手写迁移不符——详见 §10 批次七）。

**低**

8. ~~移除死依赖~~ ✅ 已修复（2026-10-11，reactflow/d3-force/@types/d3-force/react-hook-form/@hookform/resolvers 全部卸载）。
9. **P3-2 清理演示数据与近重复的 DeepSeek 提供商行**。
10. **星云渲染两份拷贝的同步问题**（见 §5.5）。
11. **P2-1 批次改为流式构建**；**P2-2 补 mock 提供商的端到端集成测试**。

**新增（2026-10-11）**

12. ~~无按组织的单活跃运行锁（P1-7 余项）~~ ✅ 已修复 —— `reserveDiagnosisAudit` 组织级活跃检查（新增 `organization_busy` → 409）；`createBrandProbeRun` 组织级单活跃锁（409）。

---

## 7. 文档索引

本文是开发过程的**唯一总记录**。以下文档是**活文档**，保留且应继续维护：

| 文档 | 用途 |
|---|---|
| `README.md` | 项目门面：能力清单、环境变量、种子账号、runbook 入口 |
| `AGENTS.md` / `CLAUDE.md` | 编码代理指令（含"这是你不熟悉的 Next.js 16，改动前先读 `node_modules/next/dist/docs/`"） |
| `PROJECT.md` | ★ 本文件 |
| `docs/architecture/route-map.md` | 路由树、API 分组、`(app)` 遗留路由的处理规则 |
| `docs/architecture/data-object-map.md` | 数据对象归属边界（新增 AI 输出路径前必读） |
| `docs/architecture/entity-type-design.md` | 实体类型设计 |
| `docs/architecture/brand-only-coupling-map.md` | 品牌耦合点与实体化迁移路径 |
| `docs/runbooks/production-deploy.md` | 生产部署手册 + 上线验证清单 |
| `docs/runbooks/deployment-readiness.md` | 部署就绪检查 |
| `docs/runbooks/local-validation.md` | 本地校验 |
| `docs/incidents/2026-09-13-*.md` | 采样重试循环事故复盘 |
| `docs/design-system.md` | 设计系统 |

---

## 8. 本地开发须知

```bash
npm install
cp .env.example .env
npm run db:generate && npm run db:migrate && npm run db:seed
npm run dev                      # localhost:3000
npm run worker                   # 需 REDIS_URL；独立终端
npm run validate:local           # 全栈校验（需 dev + worker 在跑）
```

- **种子账号**：运营 `operator@aeo.local` / `Operator@123456`；客户 `demo@observable-ai.local` / `Customer@123456`。
- **发布门禁**：`npm run trust:release-gate` = `trust:readiness` → `prisma validate` → `tsc --noEmit` → `npm test` → `eslint` → `next build`。
- **不要删除 `.local/`**：其中 `postgres-data/` 是**本地开发数据库的数据目录**（含已配置的 AI 提供商、用量记录等），不是临时文件。
- `.env` 虽被 gitignore，但是**必需**配置（`DATABASE_URL`、`ENCRYPTION_KEY`、`EMBEDDING_API_KEY` 等）。
- 根目录的 `.*.log`、`.next/`、`.artifacts/` 均为本地产物且已被 gitignore，可随时清理（`npm run build` 会重建 `.next`）。

---

## 9. 环境变量（生产）

```
POSTGRES_USER  POSTGRES_PASSWORD  POSTGRES_DB  DATABASE_URL  REDIS_URL
ENCRYPTION_KEY                  # 加密提供商 API Key（AES-256-GCM）
REPORT_SIGNING_KEY_ID           # Ed25519 报告签名
REPORT_SIGNING_PRIVATE_KEY
REPORT_SIGNING_PUBLIC_KEYS      # 支持轮换（多公钥）
S3_* / OBJECT_STORAGE_*
APP_BASE_URL
TRUSTED_PROXY                   # 仅当为 true 才信任 X-Forwarded-For 做按 IP 限流
WEBSITE_CRAWL_ENABLED
EVIDENCE_RAW_RETENTION_DAYS  AUDIT_LOG_RETENTION_DAYS
DELETED_PROJECT_PURGE_DAYS   BACKUP_RETENTION_DAYS
ALLOW_LOCAL_DIAGNOSIS           # 仅开发：生产默认要求真实 worker
```

---

## 10. 重构计划（2026-10-11 全库审查产出）

> 依据：四个方向的并行深度审查（API 层 59 路由 / server 163 文件 / 前端 / 工程基础设施）。
> 原则：不推翻现有架构（Server Component 直连服务层、durable-first 队列、手写 canvas 星云、shadcn 体系均保留），
> 按"纯函数 / 仓储 / 编排"垂直拆分，每批 1-2 个 PR，批次间跑 `npm run trust:release-gate`。

### 批次一：正确性与安全

1. 【P0】**customer_viewer 写权限漏洞** —— `canWriteCustomerData` 仅 4 个路由检查；约 18 个变更端点
   （项目 PATCH、竞品增删、runs、experiments 三件套、diagnosis/start、stop-sampling、keywords/queries
   generate、opportunities、question-territory、semantic-nebula、semantic-coverage、probe-runs）viewer 可调。
   修法：新增 `requireProjectWriteSession(projectId)` 统一"session+角色+项目成员"三查，替换全部变更端点。
2. 【P0】**事务缺失与并发竞争** —— `jobs/stage.ts` 对 result JSON 读-改-写与 worker `mergeResult` 竞争
   （stage history 丢失风险）；`probe-runner.ts persistProbeSuccess` 多表写无事务；`proof-service.ts:360`
   嵌套循环逐条 upsert（N+1）。
3. 【P0】权限静态检查脚本（仿 `check-api-trace.ts` 模式）+ 纯函数权限测试，进 release gate。

### 批次二：断环与错误统一

4. 【高】断循环依赖：`brand-probes/token-cost` → `ai/pricing`（ai 层 5 处反向 import）；
   `SubjectContext` 下沉独立类型模块（3 个 prompt 文件反向依赖）；`semantic-unit` zod schema 上移
   （`answer-extractor` ↔ `entity-vector-space` 互引）。
5. 【高】CipError 落地：78 处裸 `throw new Error` 迁移；废除 `"NON_RETRYABLE_PROVIDER_ERROR:"` 字符串前缀协议
   （worker 改读 typed 属性）；probe-runner 私有重试、json-executor 单次 repair、execution-policies timeout
   三套重试策略收敛为 ai 层统一 policy executor。

### 批次三：API 与 i18n 收敛

6. 【高】API 三层高阶包装：`withAuth`（消除 ~85 处 auth 前导码）、`runAnalysisJobOrInline()`
   （opportunities/question-territory/semantic-nebula 三处逐字重复的 enqueue→内联状态机）、
   `apiError(status, code, msg)`（统一错误负载，wrapper 不再 clone-re-serialize 补 traceId）。
   zod schema 全部上移 `src/server/validation/`；`ApiCtx<T>` 公共类型。
7. 【高】i18n 收敛：`en` 加 `satisfies typeof zhCN`；页面内联 `zh ?` 三元（app 页 86 处）与
   `cognition-brief.ts`/`proof-copy.ts` 逐步并入 dictionary；`apiFetch<T>` + `usePolling` 统一前端请求。

### 批次四：拆分与卫生

8. 【中】八个巨型文件按纯函数/仓储/编排拆分：proof-service(734)、probe-runner(696)、cip-metrics(589)、
   semantic-term-extractor(562)、opportunity-service(521)、cognition-universe.tsx(928)、reports/page.tsx(819)、
   audit-status-panel.tsx(669)。diagnosis/start+status 两路由（合计 458 行，内含 80 行本地 worker）下沉 server 层。
9. 【低】依赖卫生：删 `reactflow`/`d3-force`/`@types/d3-force`/`react-hook-form`/`@hookform/resolvers`
   （均零引用）；`shadcn` → devDependencies；删 4 个零引用文件（auth/demo-user、brand-probes/question-text、
   semantic-nebula/featured-nebula、position-summary）；`asRecord/asArray`（15+ 文件重定义）收敛到 utils/coerce。
10. 【低】env 集中 `src/lib/env.ts`（33 文件散布 process.env，config.ts 默认值与 .env.example 已漂移）；
    recharts 唯一使用点懒加载；`[locale]`/`[projectId]` 段补 error.tsx；schema 拆多文件 + String 状态字段收敛 enum；
    job registry（queue/client.ts jobType union + worker if-chain + 死队列三处分散）。

### 明确不做

- 页面层不改 API-first；星云 canvas 引擎不动（LOD 验收基线仍有效）；不新建 server 子目录；
  starcloudtool 双拷贝同步在批次四后再处理。

### 进度（2026-10-11 执行）

- [x] **批次一** —— 新增 `src/server/auth/api-access.ts`（`requireProjectAccess({write})` / `requireWriteSession`），
      21 个路由文件的 34 个变更处理器全部接入（GET 同步收敛）；`scripts/check-api-auth.ts` 静态门禁
      （含 admin `write:true` 强制、auth 路由豁免表）进 `npm run check:api-auth` 与 trust:release-gate；
      `roles.test.ts` 全角色矩阵测试（19 用例）。事务修复：`jobs/stage.ts` 重写为 `FOR UPDATE` 行锁下的
      读-改-写（`mergeAnalysisJobResult`），worker.ts 两个完成路径与 diagnosis/start 内联 worker 全部改走
      合并写入；`persistProbeSuccess` 三表写包进 `$transaction`。
- [x] **批次二** —— 断环：`brand-probes/token-cost` → `ai/pricing`（连同测试，5 个引用方更新）；
      `semantic-nebula/{ontology,semantic-unit}` → 新建 `src/server/semantics/` 共享词表层（15 个文件
      import 更新）；`SubjectContext`/`SubjectComparison` → `projects/subject-context.ts` 纯类型模块
      （ai/prompts 3 处反向依赖解除，`grep` 验证 ai→领域目录运行时 import 清零）。
      CipError 落地：新增 `nonRetryable` 标志 + `isNonRetryableError()`；probe-runner 抛
      `CipError(PROVIDER_FATAL_ERROR, nonRetryable)`；worker.ts 两处改读 typed 标志（保留旧前缀兼容）；
      `observability.test.ts` 补断言。78 处裸 throw 的全量迁移与重试策略三套合一**未做**（后者与 probe-runner
      拆分绑定，见批次四）。
- [x] **批次三（部分）** —— 新增 `src/server/jobs/inline-run.ts`（`runAnalysisJobOrInline`），opportunities /
      question-territory / semantic-nebula 三处逐字重复的 enqueue→内联状态机收敛为一处；
      `dictionaries.ts` 增加 `Dictionary` 类型（WidenLiterals）并约束 `en`，两 locale key 漂移从此编译期报错
      （tsc 验证当前无漂移）。**未做**：页面内联 `zh ?` 三元迁移（86 处）、copyFor 迁移、apiError 助手、
      剩余 GET 路由的 withAuth 包装、apiFetch/usePolling。
- [x] **批次四（部分）** —— 死依赖移除：`reactflow`/`d3-force`/`@types/d3-force`/`react-hook-form`/
      `@hookform/resolvers`（npm uninstall）；`shadcn` → devDependencies；删除零引用的
      `auth/demo-user.ts`。**审计更正**：`question-text.ts`、`position-summary.ts`、`featured-nebula.ts`
      实际有引用（原审查误报），保留。recharts 懒加载：新增 `semantic-coverage-charts-lazy.tsx`
      （`next/dynamic` + `ssr:false`，已核对随附 lazy-loading 文档）。新增 `[locale]/error.tsx` 与
      `[projectId]/error.tsx` 段级错误边界。
- [x] **批次五：正确性收尾 + 权限矩阵（2026-10-11 第二轮）**
  - **限流**：`rate-limit.ts` 新增 `enforceOrgRateLimit`（组织/用户桶）与 `rateLimitBlockedResponse`（统一 429/503），
    接入 10 个昂贵端点（每路由常量：diagnosis-start 10/h、probe-runs 10/h、生成类 20-30/h）。
  - **单活跃运行锁（P1-7）**：`reserveDiagnosisAudit` 在原 advisory lock 内新增组织级活跃检查
    （同项目→existing，跨项目→`organization_busy`→409）；`createBrandProbeRun` 组织级单活跃锁。
  - **CI**：deploy.yml 三处 `exec` 加 `< /dev/null`（readiness 修复）；validate job 新增
    `test:auth-matrix` / `check:api-auth` / `check:api-trace`；`check-api-trace.ts` 补公开路由豁免表
    （前缀匹配，57 通过 + 2 豁免）；`check:api-trace` 进 release gate。
  - **启动校验**：`src/instrumentation.ts`（register 钩子）；`db.ts` globalThis HMR 守卫。
  - **杂项**：登录 TraceEvent 改存 `emailHash`；`retention.ts` 单次 200 对象上限 + 批量行删除。
  - **权限矩阵测试**：`src/server/security/api-auth-matrix.test.ts` —— handler 级直调 24 个变更处理器 ×
    3 身份（anonymous→401 / customer_viewer→403 / operator_viewer→403），mock session/db/rate-limit 三个 seam，
    无需基础设施；`npm run test:auth-matrix`（`node --experimental-test-module-mocks --import tsx`），
    CI 与 release gate 均接入。注意坑：`mock.module` 必须以全局 tracker 为接收者调用（`.bind(mock)`），
    提取引用会丢内部绑定；运行时用 `exports` 而非 deprecated 的 `namedExports`（@types/node 尚未跟上，需 cast）。
- [x] **批次六：probe-runner 拆分 + diagnosis 下沉（2026-10-11 第三轮）**
  - **probe-runner（707 行）拆为四模块 + 编排器**：`retry-policy.ts`（错误分类/退避/sleep，纯函数 +
    27 行测试，是传输层重试分类的单一归属；json-executor 的单次 repair 属结构化输出修复机制，非传输重试，
    保留原样）、`ai/prompts/probe-executor.ts`（probeResultExample + batch/single prompt 构造，
    消灭内联中文 prompt）、`probe-persistence.ts`（persistProbeSuccess 事务 + markProbeFailed +
    `ProbeWithRun` 类型归属）、`batch-executor.ts`（executeBatch/microBatch/single + BatchOutcome）；
    `probe-runner.ts` 只剩 285 行编排（worker 池、吞吐控制、停止条件、run 结算）。
  - **diagnosis 路由下沉**：`server/diagnosis/status-service.ts`（状态聚合 + buildExecutionProgress +
    成本预估，230 行出路由）、`server/diagnosis/local-runner.ts`（内联 worker + removeQueuedRedisJob）；
    start/status 路由收敛为"门控 + 调用"薄层。
  - **顺带修复**：instrumentation.ts 曾把 pg/Prisma 打进 Edge 运行时（build 报 Ecmascript error），
    按 Next 文档用 `NEXT_RUNTIME === "nodejs"` 门控 + 动态 import，打包错误清零。
- [x] **批次七：job registry、retention 调度、迁移漂移门禁（2026-10-11 第四轮）**
  - **队列收敛**：`QUEUE_NAMES` 删除 3 个无消费者的死队列（response.analyze / entity.graph.build /
    report.generate）；12 个 jobType 收敛为 `ENQUEUEABLE_JOB_TYPES`（6 个活类型）；worker.ts 语义队列的
    if-chain 换成 `SEMANTIC_JOB_HANDLERS` 映射表（`Record<Exclude<EnqueueableJobType,"sampling_run">,...>`
    —— 新增 jobType 不配 handler 直接编译失败）；两个 Worker 各约 30 行的 catch 尾部抽成 `failAnalysisJob`；
    admin 队列重试端点对退役队列/类型显式 409（不再让重试进黑洞）。
  - **retention 调度（P2-3）**：worker 进程内置每日清扫（首跑延迟 5 分钟），`cleanup-retention.ts` 保留为
    手动入口。
  - **迁移漂移门禁（P1-4）**：`prisma.config.ts` 加 `shadowDatabaseUrl`；CI validate job 加 postgres
    service + `migrate diff --from-migrations --exit-code`。**本地验证时门禁抓到三处真实漂移，全部修复**：
    ① schema 的 `@@unique([runId,queryId,modelKey,sampleIndex])` 从未生成迁移——生产库仍 enforce 3 列旧索引
    （新增对账迁移 `20261011000001_migration_drift_reconciliation`：换 4 列唯一索引 + 清除
    cognition_experiments 两个遗留 DEFAULT；数学上安全：3 列唯一成立则 4 列超集必然唯一）；
    ② `metric_snapshots` 手写迁移是 `createdAt DESC`，schema 声明为升序——schema 补 `(sort: Desc)`；
    ③ `evidence_claims` 手写迁移索引名 65 字符被 Postgres 截断到 63——schema 用 `map:` 钉到截断后真名。
    现状：`migrate diff --exit-code` = 0（No difference detected）。
- [ ] **未做（留给下一批）**：剩余巨型文件（proof-service 734、cip-metrics 589、semantic-term-extractor 562、
  opportunity-service 521、cognition-universe 928、reports/page 819、audit-status-panel 669）、
  env 集中 `src/lib/env.ts`、schema 拆多文件 + Prisma enum 清理（6 个退役 jobType 仍在 enum 里）、
  API 路由的 DB 依赖集成测试与 e2e、78 处裸 throw 全量迁移 CipError、
  i18n 内联三元迁移（86 处）、apiFetch/usePolling、AdminTablePage、starcloudtool 双拷贝接回。

**验证记录（第四轮）**：`prisma generate/validate` ✓ · `migrate diff --exit-code` = 0 ✓ ·
`tsc --noEmit` ✓ · `npm test` 224/224 ✓ · `test:auth-matrix` ✓ · `check:api-auth` 34 ✓ ·
`eslint src` ✓ · `next build` ✓。前六批已落盘（至 dc42c3a），本批改动未提交。
