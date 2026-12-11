# AGENTS.md

给在本仓库里工作的 AI / Agent 的执行手册。只写能直接照着做的事；每条结论都能在指出的文件里核对。

## 0. 仓库是什么

浏览器端《Petit Planet》（星布谷地）地图编辑器：React 18 + Vite + Zustand + PixiJS（2D）+ three.js（3D），**纯前端静态站点**，规则校验全部在浏览器内完成。

- 上游：`Stry233/PetitMaker`（本仓库是 fork），当前基线 `v2.3.622` / commit `72de374d`。
- 许可：代码 FSL-1.1-ALv2；品牌与原创美术 All Rights Reserved；第三方见 `docs/THIRD_PARTY_NOTICES.md`。代码提交需 DCO：`git commit -s`。
- 唯一的服务端代码是 `edge/sign-in.js`（阿里云 ESA edge function，ModelScope OAuth 换 token）。`wrangler.jsonc` 只托管静态资源，不跑 Worker 脚本。
- 代码、标识符、注释、测试名一律英文；界面文案只放在 `src/i18n/locales/`。

## 1. 环境

- Node **>= 24**（`.node-version` = `24`，`package.json` 的 `engines`）。`npm ci` 安装；不要用 `npm install` 改 lockfile。
- 构建期用到原生依赖 `sharp`（PNG 转 WebP、图标图集），Linux 上有预编译包，不需要本地编译链以外的工具。
- 仓库自带 `scripts/build-info.json`（构建戳）。**没有 git 历史也能构建**；但 `npm run build` 在戳文件缺失时直接抛错（`vite.config.ts:237-239`）。

## 2. 命令：真实行为与边界

| 命令 | 实际做什么 | 说明 |
|---|---|---|
| `npm run dev` | `vite` 开发服务器 | 首次编译较重；`__PETIT_API` 只在 dev 挂到 `window` |
| `npm run build` | `tsc -p tsconfig.json` + `vite build` + `build-legal-pages.mts` | 产物 `dist/`，可直接静态托管 |
| `npm run build:release` | `legal:validate` → `stamp:check` → `tsc` → `vite build` → `PETIT_RELEASE=1 build-legal-pages` | 发布路径，不是 `build` |
| `npm run build:lite` | `tsc` + `vite build --mode lite` + 打包 ZIP | 产物 `dist-lite/<host>`、`artifacts/lite/` |
| `npm run build:taptap` | `PETIT_WEB_HOST=taptap vite build` + 打包 | 产物 `dist-taptap/`、`artifacts/taptap/` |
| `npm run lint` | 三个 `tsc` 程序（根 / `scripts` / `src/__tests__`）+ `eslint` | 类型、未用变量、strict 全在这里 |
| `npm run test:run` | `vitest run --project 'unit-*'`（553 个单元测试文件） | 日常主验证 |
| `npm run test:spec` | 只跑 `src/__tests__/spec`（118 个规格测试文件） | 行为规格 |
| `npm run test:all` | `unit-*` + `contracts` + `tooling` | 改分层/脚本/工具链时用 |
| `npm run guards` | 5 个私有 guard（不存在则跳过）**+ `vitest run --project contracts`** | 分层、门面、纯度等结构契约 |
| `npm run check` | `lint` → `lint:exports` → `guards` → `build:web` → `test:run` | 最全的本地闸门，耗时以十分钟计 |
| `npm run docs:generate` / `docs:check` | 重写 / 校验 `docs/ARCHITECTURE.md` 的 5 个生成区 | **不在 `check` 链里**，改生成源后必须手动跑 |
| `npm run legal:headers` | 重新生成 `public/_headers` 与 `index.html` 的 CSP meta | 改 `security/headers-policy.ts` 后必跑 |
| `npm run legal:licenses` | 生成 `docs/THIRD_PARTY_NOTICES.md` 与 `licenses/` | 改依赖后必跑 |
| `npm run stamp` | 从 git 历史写 `scripts/build-info.json` | 唯一产出 build number 的地方；拒绝 shallow clone，拒绝降号 |

公开快照里**不可用**、不要依赖的脚本：`hooks:install`（缺 `.githooks/` 与 `scripts/internal/`）、`test:boot` / `test:journeys`（缺 `scripts/internal/`）、`lint:exports`（缺 `scripts/internal/`）、`data:refresh`（同上）。`test:e2e` 可用但当前 0 个 e2e 文件。

## 3. 心智模型：一次编辑怎么走到像素

所有地图变更都是 `Command`，只有一条执行路径（`core/commands/command-executor.ts`）：

1. 工具 / verb / agent / dev API 构造命令 → `executor.execute(cmd)`。
2. `registry.resolve()` 求“落地形态”（桥、坡道吸附），再跑 pre-command 规则；有错即拒绝，状态不变。
3. 成功则快照受影响格 → `applyCommand` → 写 history → 发 `cells-changed` / `objects-changed`。
4. 一次手势的命令属于同一个 `Stroke`；`stroke.commit()` 依次跑：road reconcile（`beforeValidate`）→ post-stroke 规则 → **auto-revert 循环**（逐条回退非法命令，且永不进 redo 栈）→ edge-cut reconcile（`afterValidate`）→ `collapseHistory` 合成一条 undo。
5. 视图从事件重绘；store 从不直接调用视图。

结果：**没有第二条写地图的路径**。想让某个功能改地图，就产出 `Command` 并交给 executor，不要直接改 `gridState.cells`。

### 谁能写地图

| 入口 | 位置 | 用途 |
|---|---|---|
| 指针工具 | `src/tools/pointer/`（实现 `tools/pointer/runtime/` 的契约） | 用户交互 |
| 编辑器 verb | `src/editor/operations/`（签名首参是 `EditContext` / `MapPort` / `SessionPort`） | UI、测试 |
| Agent 工具 | `src/agent/tools/`，经 `AgentToolDeps.getExecutor()` + `runStroke` | 助手 |
| Dev API | `src/editor/dev/editor-api.ts`，`window.__PETIT_API` | 开发调试 |

Agent 工具**不调用** `editor/operations/`；两者共用底层 executor 与规则。

## 4. 分层：导入只能指向下

`src/` 的每个顶层目录是一层，顺序由 `scripts/layers.mts:LAYERS` 唯一规定：

```
entry → ui → legal → agent → editor → io → view → pipelines → tools
      → i18n → rules → state → config/assets → platform → core
```

铁律：**模块只能 import 自己这一层或更低的层。** 例外只有“type-only import 向上”，且必须在 `src/__tests__/repo/import-direction-allowlist.json` 里写明理由；允许列表**只减不增**，条目清空即删除该文件。违例由 `src/__tests__/repo/import-direction.contract.test.ts` 与 `src/__tests__/ui/ui-import-direction.contract.test.ts` 拦下。

`src/core` 内部再分层，顺序由 `scripts/layers.mts:CORE_FOLDERS` 规定：

```
base < game < grid < provenance < model < commands < domain/terrain < domain/edge-cut
```

低层需要高层答案时的唯一模式：**声明窄接口 + 由构造函数/参数注入**。现有两例：`core/model/rule-dispatcher.ts`（`RuleDispatcher`，registry 的只读切片）、`core/model/road-lookup.ts`（`RoadLookup`，哪个物体覆盖了这格）。不要 import 上层实现。

其它跨层禁区（各有契约测试）：
- `src/ui/` 只呈现：handler 只调一个 store action 或一个 verb；读 `io/`、`tools/`、`pipelines/` 只能经它们的 `facts.ts` 门面。
- `src/tools/` 里除 `pointer/` 外都不得 import `pointer/`（`src/__tests__/tools/doors.contract.test.ts`）。
- `pipelines/` 之间互不 import；`tools/` 与 `view/` 都不与 `pipelines/` 相连。

## 5. 目录地图（`src/`）

| 层 | 放什么 | 关键入口 |
|---|---|---|
| `core/` | 引擎地板：纯原语、游戏档案、网格、命令与两相校验、地形与切角域 | `model/types.ts`、`commands/command-executor.ts`、`game/profile.ts` |
| `platform/` | 浏览器与构建边界：构建身份、edition、存储、设备、输入、异步、远端、全局通道 | `build/edition.ts`、`storage/prefs.ts`、`async/` |
| `config/` | 静态数据：835 个物品 JSON + 778 个 `.model.json` 侧车、分类、内置地图 | `catalog/categories.ts`、`maps/` |
| `assets/` | 图标、字体、团队图、光标表、品牌色 | `brand-palette.ts`、`fonts/family.ts` |
| `state/` | Zustand store、catalog 查询、对象几何、整图派生、选择、编辑语汇、键位 | `store.ts`（**组合根**）、`slices/engine.ts`、`executor.ts` |
| `rules/` | 两相规则，一文件一族 | `index.ts`（注册顺序）、`registry.ts`、`legality.ts` |
| `i18n/` | 7 套语言表（en / zh / ja / fr / ru / th / id）+ 术语 | `locales/en.ts`、`keys.ts`、`context.tsx` |
| `tools/` | 指针工具 + 与生成/助手共用的编辑库 | `pointer/runtime/`、`generation/`、`macros/`、`placement/`、`repair/` |
| `pipelines/` | 独立特性管线，一个目录一个门 | `moderation/`、`planet-scan/`、`stylize/` |
| `view/` | 两个活的编辑视图 + 共享指针机 | `map2d/`、`map3d/`、`interaction/press/`、`active-view.ts` |
| `io/` | 存档、分享、图片导出、导入 | `save/json-codec.ts`、`share/` |
| `editor/` | 活编辑器：会话、verb、host、命令体、助手外的手册页、dev API | `session/context.ts`、`operations/`、`host/host.ts` |
| `agent/` | LLM 助手 harness | `core/loop.ts`、`tools/registry.ts`、`providers/` |
| `legal/` | 法务文档源与静态 HTML 生成 | `config.ts` |
| `ui/` | 外壳与界面：`app/`、`shell/`、`chrome/`、`agent/`、`design/`、`primitives/` | `ui/app/App.tsx`、`ui/design/tokens.ts` |

`src/state/store.ts` 是唯一组合根：9 个切片在一次 `create()` 里组合；`engine` 切片持有活 `GridState`、`CommandExecutor`、**跨 map 存活**的 `EventBus`。换图只换 executor（`loadMap` 里 `createExecutor`），总线不换。

## 6. 引擎不变量（写代码前先读）

- 网格行主序：`cells[y][x]`，`x` 列、`y` 行；越界读返回 `null`，写 no-op（`core/model/grid-model.ts:4-5,42-61`）。
- 地形网格相对对象网格左上偏移半格：地形格 `(x,y)` 覆盖 `[x-0.5, x+0.5)`（`core/game/profile.ts:8-19`）。同一个 `MacroCoord` 在两套网格上不是同一块地。
- `ELEVATION_MAX = 9`；地面 elevation 0 是游戏的第 1 层（`layerNumber = e + 1`）。`GROUND_SUPPORT_LAYER = 1`。
- `CHUNK_SIZE = 16`；每 chunk 负载上限 `CHUNK_LOAD_LIMIT = 10_000`；自定义星球每边最多 16 chunk。
- `BASE_SUPPORT = { fromLayer: 4, reach: 3, window: 3 }`（V-MTN-03：4 层及以上的山，需要 3×3 窗口的支撑）。
- `Corners` 是定长四元组，顺序 `[0,1,2,3] = 左上/右上/左下/右下`（`index = row*2 + col`）。**`corners` 缺失即 square**；全 `'empty'` 表示删除该地形/道路。
- `patchOnly` 是 Γ 装饰补片，不贡献质量；`patchBase` 缺失回退为 `elevation - 1`。
- `PlacedObject` **没有 category 字段**，类别只能经 `catalogId` 反查（`state/catalog.ts:categoryOf`）。地标也是普通对象，靠 `width/height/icon/color` 自描述。
- `Command` 只有 5 种：`PaintTerrain`、`EraseTerrain`、`PlaceObject`、`RemoveObject`、`TrimCorners`（后者再按 `layer` / `patchOnly` 分三形态）。**生产代码只能经 `core/model/command-build.ts` 的 builder 构造命令**；undo 快照在 `HistoryEntry` 上，绝不放命令里。
- `ValidationError.cells` 必须列出**全部**违规格，不是第一个；`rects` 存在时只画 rects。
- 一次 `commitStroke` 里，auto-revert 掉的命令**永不进 redo 栈**；`history-applied` 只由 `undo()`/`redo()` 发出。

## 7. 规则层

两相：`PreCommandRule`（可带 `resolve`，逐命令、按 `appliesTo` 过滤）与 `PostStrokeRule`（全图扫描）。注册顺序就是拒绝错误的顺序（`src/rules/index.ts:25-51`）：

| 相 | id | 文件 |
|---|---|---|
| pre | `V-LOCK-01` `V-LOCK-02` | `layer-lock.ts` `locked-object.ts` |
| pre | `V-MTN-01` `V-MTN-02` `V-WTR-01` | `elevation-range.ts` `floating-block.ts` |
| pre | `V-PLACE-BLOCK` `V-PLACE-TRAIT` `V-PLACE-DOOR` | `object-blocks-terrain.ts` `placement.ts` `door-ground.ts` |
| pre | `V-GROUND-LOCK` `V-ZONE-01` `V-PLACE-OVERLAP` `V-PLACE-MAX` `V-CHUNK-01` | `ground-lock.ts` `zone-restriction.ts` `placement-overlap.ts` `placement-max-count.ts` `chunk-load.ts` |
| post | `V-MTN-03` `V-WTR-02` `V-WTR-03` `V-PLACE-COATED` | `base-support.ts` `water-containment.ts` `waterfall-uniformity.ts` `object-on-coating.ts` |
| pre（仅星球会话） | `V-PLANET-01` | `planet-ground.ts` |

新增规则：在 `src/rules/<family>.ts` 用 `definePreRule` / `definePostRule` 写，加进 `src/rules/index.ts:ALL_RULES` 的正确位置，补 `messages.ts` 的文案 key，给 `docs/spec/rules.md` 增加需求 id，并写一个标题以 `[<ID>]` 开头的测试。**永远不要为了让测试通过而放宽规则**；`repairRules`（`src/rules/repair-rules.ts`）是唯一允许的局部豁免机制，只在打开地图修复时使用。

## 8. 存档与分享

- 存档 `CURRENT_VERSION = 3`（`io/save/format/types.ts:11`）。迁移在 `io/save/format/migrations/`，**append-only、纯 JSON→JSON、只升不降**；读到 `version > CURRENT_VERSION` 抛 `future-version`，绝不猜测。
- 一个新可选段不需要 bump 版本，由它自己的 codec 校验未知输入。
- canonical（`io/save/canonical.ts`）：只有 version/templateId/cells/objects；无时间戳；对象按几何键排序；id 重写为 `o0..oN`。分享码的内容哈希是 `sha256(canonical bytes + 各记录 u32 长度前缀)`。
- 分享码帧版本 `FRAME_VERSION = 8`（`io/share/codec/payload.ts:46-61`）；低版本仍可读，高版本报 `future-version`。写入前编码器会**自解一次**校验。
- 冻结的线格式表**只能追加**：`io/share/codec/catalog-order.ts`（catalog 线序，退役 id 保留槽位）、`template-mask.ts`、`map-coder.ts` 的 `MODEL_VARIANTS`、`io/save/format/migrations/*`。改动它们等于改变已发布码的语义。
- 所有读取失败统一抛 `ImportError`（`malformed | not-an-image | no-payload | future-version | corrupt | decode-failed | incompatible-template`）。新增拒绝类别要同时改 `io/save/import-error.ts` 与 UI 文案。

## 9. 界面层

- `ui/` 只呈现。设计值只有一个家：颜色、阴影、z-index、半径、间距、动效时长在 `src/ui/design/`（`tokens.ts`、`motion/`、`drawing-palette.ts`）；别处只引用名字。
- 读地图变化只有一个信号：`useMapRevision()`（`src/ui/session/use-map-revision.ts`）。派生值用 `useMapDerived`；每帧最多读一次用 `useCanvasFact`。不要自己在组件里订阅 `gridState` 做 memo。
- 所有用户可见文本走 i18n：key 加到 `src/i18n/locales/en.ts`，并补齐其余 6 套语言的原生文案（不是机翻占位）。UI 文案禁用破折号与点分隔符（规则见 `CONTRIBUTING.md:121`）；缺 key 会被 `src/__tests__/i18n/parity.test.ts` 拒绝。层号只能经 `layerNumber()`，不能把 elevation 直接塞进文案。
- edition 差异只读 `platform/build/edition.ts` 的能力常量；**禁止**在界面里写 `if (IS_LITE)` 或 `host.id === 'xhs'`。

## 10. 助手（`src/agent/`）

- 一句话架构：**log 就是状态**。`core/log.ts` 的 `SessionEvent` 是唯一真相；面板（`project-view.ts`）与线上消息（`project-messages.ts`）都是它的投影。`core/loop.ts:runJob` 的状态只有 log，所以同一份 log 可以从任意位置续跑。
- 43 个工具在 `tools/names.ts:TOOL_NAMES`，每个在 `tools/<domain>.ts` 用 `defineTool` 声明 `access: 'read' | 'write' | 'wide'`；写操作必须走 `tools/stroke.ts:runStroke`（`executor.transaction` + `ProvSource.AiWrite`）。改工具面要同时改 `names.ts`、`registry.ts:TOOLS`、权限集。
- 审批由 oversight × access 决定（`core/gates.ts:shouldGate`）：`strict` 问所有写，`checkpoint` 只问 `wide`，`autopilot` 不问；`allow-always` 只对本次会话生效。审计“是否被显式批准”读 gate 对，不读 allow-always。
- Provider 为 12 家 BYOK（`providers/defaults.ts`），SDK 首次请求时才加载。API key 只能经 `agent/security/credential-store.ts`，落在 `platform/storage/vault.ts`（IndexedDB + 不可导出 AES-GCM key）；**key 绝不进 Zustand state，绝不写进日志**。
- 改提示词：`agent/prompts/*.md`；改技能：`agent/skills/` 的 `SKILLS` 记录 + 同目录 md。

## 11. 构建与平台

Edition 是四个正交维度，不是一个枚举：

| 维度 | 取值 | 决定 |
|---|---|---|
| `IS_LITE` | 构建模式 `--mode lite` | 离线版：无网络、无 worker、无助手 |
| Lite 容器 | `xhs`（默认） / `bilibili` | 能力旗标、语言集、SDK、包大小上限 |
| Web 宿主 | `taptap` / 无（站点） | 降级 target（chrome89）、相对 base |
| 部署目标 | `global` / `cn` | 语言、域名、ICP、CSP 来源、登录 provider |

构建期注入的常量（`vite.config.ts:298-313`，类型在 `src/vite-env.d.ts`）：`__PETIT_LITE__`、`__PETIT_TARGET__`、`__PETIT_LITE_HOST__`、`__PETIT_WEB_HOST__`、`__PETIT_EXPORT_SITE_MARK__`、`__PETIT_MODERATION_DIR__`、`__PETIT_WORKER_FILES__`、`__APP_VERSION__`、`__BUILD_NUMBER__`、`__BUILD_SHA__`、`__BUILD_DATE__`。`src/` 里只读 `import.meta.env.BASE_URL` / `DEV` / `MODE`。

- 构建戳：`scripts/build-info.json` 是唯一 build number 来源，按 `lastRelease`/`release` 推版本；生产构建无戳直接失败。
- 环境变量：`PETIT_TARGET`、`PETIT_BASE_PATH`、`PETIT_WEB_HOST`、`PETIT_LITE_HOST`、`PETIT_RELEASE`、`PETIT_EXPORT_SITE_MARK`、`VITE_EXTRA_CONNECT_SRC`、`VITE_EXTRA_FONT_SRC`。
- CSP / 响应头：策略在 `security/headers-policy.ts`，产物是 `public/_headers` 加 `index.html` 的 meta 子集。`script-src` 保持 `'self'`，因此**不允许内联脚本**（`modulePreload.polyfill: false` 就是为此）。
- 静态托管的文件数上限不同：Cloudflare 20 000、ESA 2 000（`src/platform/build/deploy-targets.ts`）；`vite build` 超限直接失败。
- `dist/` 直接可部署；`public/` 会被原样复制到根，`_headers`、`boot-guard.js`、`manifest.webmanifest` 都在这里。

## 12. 自托管镜像（`docker/`）

静态站点，所以镜像 = 一次构建 + 一个静态服务器；没有 Node 运行时，没有服务端逻辑。

| 文件 | 作用 |
|---|---|
| `docker/Dockerfile` | 五个 stage：`deps` → `audit` → `build` → `prod`（nginx）与 `dev`（Vite） |
| `docker/Dockerfile.dockerignore` | BuildKit 的随 Dockerfile 忽略文件；`docker build -f docker/Dockerfile .` 时自动生效 |
| `docker/nginx/nginx.conf` | 替换基础镜像的主配置：日志走 stdout/stderr，临时路径全在 `/tmp` |
| `docker/nginx/default.conf` | 路由（`/x/`、`/x.html`、`/x/index.html` → 308 `/x`）、缓存分层、gzip |
| `docker/nginx/security-headers.conf` | `public/_headers` 的逐条复刻（CSP、HSTS、COOP/CORP 等） |
| `docker/compose.yaml` | `prod` profile（global / cn 两个 service）与 `dev` profile |
| `docker/scan-image.sh` | trivy 扫描；fixable HIGH/CRITICAL 决定退出码 |
| `docker/sync-upstream.sh` | 快进同步上游；工作区脏或本地有提交时拒绝执行 |

```bash
docker build --network host -f docker/Dockerfile --target prod \
  --build-arg PETIT_TARGET=global \
  --build-arg PETIT_SITE_ORIGIN=https://maps.example.org .
```

`--network host` 是审计阶段的硬要求：BuildKit 自带网络在代理型 DNS 后面无法 POST 到 advisories 端点，而闸门不能静默跳过。CI 或直连网络可以省略。

发布到 GHCR（多架构必须换 container 驱动，默认 `docker` 驱动不支持）：

```bash
docker buildx create --name petitmaker --driver docker-container
docker buildx build --builder petitmaker --network host \
  --platform linux/amd64,linux/arm64 \
  -f docker/Dockerfile --target prod \
  --build-arg PETIT_TARGET=global \
  --build-arg PETIT_SITE_ORIGIN=https://maps.example.org \
  -t ghcr.io/<owner>/petitmaker:2.3.622-global \
  -t ghcr.io/<owner>/petitmaker:global --push .
```

CI 是 `.github/workflows/container.yml`：手动运行按输入构建单个目标；推 `v*` 标签时按 `vars.PETIT_SITE_ORIGIN_GLOBAL` / `vars.PETIT_SITE_ORIGIN_CN` 构建，变量为空则明确失败而不是发一个没有身份的站点。GHCR 包首次发布默认私有。

- 身份参数：`PETIT_SITE_ORIGIN`（镜像必填）、`PETIT_SITE_ICP_NUMBER/URL`（`PETIT_TARGET=cn` 时必填）、`PETIT_SITE_OPERATOR_EN/ZH`、`PETIT_SITE_*_EMAIL`、`PETIT_SITE_QQ`、`PETIT_SITE_HOST_NETWORK_*`、`PETIT_SITE_EDGE_DELIVERY_*`。**全部可选字段缺省时沿用上游值**；源码侧合并点是 `src/platform/build/site-identity.ts`，注入点是 `vite.config.ts` 的 `__PETIT_SITE__`。
- `PETIT_SITE_ORIGIN` 一旦设置，该目标不再继承上游的旧域名、搜索验证与备案；`cn` 必须自带备案，否则 `vite.config.ts` 在构建开始前报错。
- 构建走 release 语义：`tsc` → `vite build` → `PETIT_RELEASE=1 vite-node scripts/build-legal-pages.mts`。不走 `build:release`，因为它的 `stamp:check` 需要 `.git`。
- `deps`/`audit`/`build` 固定在 `--platform=${BUILDPLATFORM}`：产物与平台无关，多架构构建时 Node 只在本机架构跑一次，`prod` 阶段再按目标架构装 nginx 并 `COPY --from=build`。不这么做时 arm64 目标会在 x64 runner 的 QEMU 里跑 V8 与原生绑定，可能直接 SIGILL（构建退出码 132）。
- `npm audit --omit=dev --audit-level=high` 是构建闸门；网络失败会重试（6 次、指数退避），报告告警则失败。`docker compose build` 不携带 host 网络，代理型 DNS 环境下会卡在审计阶段，此时用 `docker build --network host`。镜像扫描是独立脚本，不在构建链里。
- dev 阶段的 `/app/node_modules` 必须在镜像内归 `node` 用户：`COPY` 只改被复制项的属主，目标目录由 root 创建。`npmmirror` 等镜像源的 audit 端点不兼容，不要用它替代。
- 分发约束（FSL-1.1-ALv2）：不得用于商业替代服务；再分发必须带许可证或其链接、不得移除版权声明；PetitMaker 名称/logo 只能用于指明来源；`src/assets` 的原创美术是 All Rights Reserved，游戏衍生素材另受游戏方约束。镜像产物已包含 `/license`、`/terms`、`/asset-licenses` 页面与 `licenses/` 目录。

## 13. 工程约定（会卡住 PR 的）

- **英文写代码**：标识符、注释、测试名、数据都英文；译文只住 `src/i18n/locales/`。
- **注释写事实**：只写代码表达不了的不变量、单位、平台行为、非显然后果；不复述代码、不写 ticket/任务号、不叙述历史行为。不用全大写强调。
- **模块级状态只有三种合法用途**：缓存、页面级注册、某个页面级机制的唯一实例。
- **测试证明规格**：`docs/spec/*.md` 一条需求一个 id；测试标题以 `[ID]` 开头（或 `spec(id, title, fn)`），引用不存在的 id 会让测试失败。行为改变时，同一次改动里更新需求。
- **测试只调代码**：不匹配源码文本、不 mock 内部模块、不断言私有字段；只有仓库结构守卫（`*.contract.test.ts`）读源码。
- **测试落位**：规格测试 `src/__tests__/spec/<area>/`；其余放主题目录；共享构造器与桩放 `_support/`；数据放 `fixtures/<domain>/`；仓库级守卫放 `repo/`。只为测试存在的导出命名 `__reset*` / `__set*`。
- **不改守卫、不加允许列表条目**：`import-direction-allowlist.json` 只减不增；条目没人用时必须删除。
- **新增持久化键必须进 `src/platform/storage/prefs.ts:PREFS`**（新键用 `petit-planet-` 前缀，旧键保持原样），给 `parse` 与 `fallback`；不要在别处裸写 `localStorage`。IndexedDB 库名登记在 `BROWSER_DATABASES`。
- **新增 UI 文案必须 7 语言齐全**，否则 i18n 对齐测试失败。
- `src/tools/pointer/**`、`src/view/interaction/**`、`src/editor/operations/**` 关闭了 inline eslint 配置：违反规则就改代码，不能用注释关规则。

## 14. 验证矩阵

| 改了什么 | 至少跑 |
|---|---|
| 任意 `.ts` / `.tsx` | `npx tsc -p tsconfig.json`（或 `npm run lint`） |
| 某模块与其调用方 | `npx vitest run <该模块的测试文件>`；跨目录再 `npx vitest related --run <源文件>` |
| 规则、地形、命令、切角 | `npx vitest run src/__tests__/rules src/__tests__/core`（或对应 spec 目录） |
| 存档 / 分享 / 导入 | `npx vitest run src/__tests__/io` |
| 生成器 / 宏 | `npx vitest run src/__tests__/tools src/__tests__/spec/generation` |
| UI 组件 | 组件测试 + `src/__tests__/ui` 下的契约测试 |
| 新增顶层目录、跨层 import、门面 | `npm run guards`（27 个契约测试） |
| `core/game/profile.ts`、`src/rules` 注册、`core/model/types.ts` 的 tool/save 声明、`scripts/layers.mts` | `npm run docs:generate`，然后 `npm run docs:check` |
| `security/headers-policy.ts` | `npm run legal:headers` |
| `package.json` 依赖 | `npm run legal:licenses` |
| 发布前 | `npm run build:release` |

行为改变却只跑类型检查不算验证；反过来，改动没碰行为就不要顺手改测试期望值。

## 15. 生成物：不要手改

- `docs/ARCHITECTURE.md` 的 `<!-- generated:*:start/end -->` 区（`npm run docs:generate`）
- `public/_headers` 与 `index.html` 的 CSP meta（`npm run legal:headers`）
- `docs/THIRD_PARTY_NOTICES.md`、`licenses/`（`npm run legal:licenses`）
- `scripts/build-info.json`（`npm run stamp`）
- `src/assets/` 里的图标图集与 `dist/` 下的资源（构建生成）
- `licenses/` 下的第三方许可文本

## 16. 已知坑

1. `scripts/internal/` 在公开快照里不存在：`hooks:install`、`test:boot`、`test:journeys`、`lint:exports`、`data:refresh` 会失败或被跳过；这是设计，不是缺陷。
2. `npm run check` 不含 `docs:check`、`legal:*:check`、`stamp:check`。改到生成源时它们不会替你兜底。
3. Vite 的 `define` 值会被缓存到重启：改了 `scripts/build-info.json` 或构建常量，dev server 需要重启。
4. 分享码/存档是**已发布的线格式**：任何字段顺序、id 分配、冻结表的改动都可能让旧码读不出。先跑 `src/__tests__/io` 的兼容 fixture。
5. `validate` / `resolve` 里禁止写状态：pre-command 规则不许改 `cmd`（要改就返回副本）也不许改 `state`。
6. 生成器必须可复现：同版本、同 recipe、同设置必须得到同一张图；随机数只从 `core/base/rng.ts` 取，平局按索引破。
7. 3D 场景与 ONNX/TensorFlow 都是懒加载块，不要把它们拖进启动图（`src/__tests__/ui/eager-bundle.contract.test.ts` 会拦）。
8. 目标是纯静态站点：不要引入需要 Node/服务端运行的运行时依赖。
