# 小何包

一个离线优先的个人记账 App：记支出 / 收入 / 转账，多账户与账户组，月度预算，分类管理，待报销，收支统计，以及 SQLite 账单文件的导入导出。

数据全部存在本机 SQLite，不联网、不上传、不需要账号。

- 版本：1.0.0（versionCode 100）
- AppID：`__UNI__54DFBFA`
- 平台：Android（arm64-v8a，minSdk 24 / targetSdk 36）

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| UI / 业务 | uni-app x（Vapor 渲染），`.uvue` + TypeScript |
| 数据 | uni-sqlite（UASM 原生模块），手写 SQL + 版本化迁移 |
| 原生扩展 | UTS 模块（`uts-export-download`），Kotlin 桥接 |
| 打包 | Android Studio + DCloud uni-app x 原生 SDK，Gradle 构建 |

选 uni-app x 而不是普通 uni-app，是因为它编译成原生渲染，长列表滑动和键盘联动的手感更接近原生；代价是文件系统、SQLite、原生模块这些 API 的行为和 Web / Node 差异很大，踩坑记录见下文。

---

## 仓库结构

```
xhb-uniapp/                 uni-app x 工程（源码，唯一需要日常编辑的目录）
├── pages/ledger/           业务页面：首页、统计、账户、我的、记一笔、预算、
│                           分类、账户详情、账单切换、待报销
├── components/             业务组件：账单列表（含滑动删除）、账户选择器、
│                           日期时间选择器、自绘键盘
├── common/ledger/          model.ts（类型与金额/日期工具）
│                           database.ts（建表、迁移、全部 CRUD）
├── common/storage.ts       本地存储安全封装（统一读写、类型收敛）
├── uni_modules/            uni-sqlite、UTS 模块等
└── unpackage/dist/         编译产物（dev / build）

xhb-android/                Android 离线打包工程（Android Studio 直接打开）
├── app/                    App 壳、清单、图标、jniLibs、assets
├── uniappx/                DCloud 运行时封装模块
├── uts-*/                  与 uni_modules 对应的原生模块子工程
├── libs/                   精简后的 SDK AAR（仅保留 arm64 + 必需模块）
├── tools/trim-runtime-aar.py   裁剪运行时 AAR（去 prefab、去 x86/armeabi）
└── keystore/               签名密钥（不入库，需自行备份）

scripts/                    本地辅助脚本（纳入版本管理）
├── copy_assets.bat         HBuilderX 资源 → Android assets 同步
└── README.md               脚本说明
```

> 根目录下的临时 `.bat` / `.sh` / `.ps1` 一律不入库，脚本请统一放进 `scripts/`。

---

## 这个项目是怎么写出来的：vibe coding

这个仓库的代码**几乎全部由 AI 按自然语言需求生成**，人负责产品判断、真机验收和最终决定。开发过程基本是这样一个循环：

1. **用一句话提需求**
   例：「长按新增记账按钮，在上方弹出最近半年用得最多的 5 个二级分类，选中后直接带进记账页」。
   不写设计文档，不拆任务，AI 直接改代码。
2. **人立刻在真机上验收**
   跑不通就把报错原文贴回来，包括堆栈和行号。
3. **AI 定位根因再改，不许叠补丁**
   这是这个项目里被反复强调的一条。早期出现过「报错 → 加个 try/catch → 又报错 → 再加一层」的情况，越改越乱；后来固定为：先查清 API 的真实行为，再动代码。
4. **决策写进日志**
   `.workbuddy-ai/memory/YYYY-MM-DD.md` 按天记录改了什么、为什么这么改、哪些坑踩过。下次开新会话时这就是上下文。

所以仓库里的代码风格是「一个人 + 一个 AI」的产物：命名直白、注释解释「为什么」而不是「做什么」、宁可多写几行也不引入额外依赖。

### 真实踩过的坑

这些坑基本构成了这个项目的技术债地图，也是 vibe coding 最贵的部分——AI 会用 Web / Node 的常识去写原生 API，然后被真机打脸。

- **`mkdirSync(path, true)` 在目录已存在时会抛 `File already exists`**，和 Node 的递归 mkdir 不一样。必须自己包一层 `ensureDir()`。
- **`appendFileSync` 不会自动创建文件**，文件不存在直接 `No such file or directory`。审计日志这种东西根本不该用文件，改用 storage 才一劳永逸。
- **打包后的 UTS / SQLite 加载方式和 HBuilderX 运行态不同**：运行态从 `uni_modules` 全路径加载 `.so`，APK 从 `jniLibs` 加载。表现为「同一个 .db 文件，运行时能导入，打包后说文件无效」。最终靠读文件头（`SQLite format 3`）兜底 + 后续结构校验解决。
- **读二进制文件不能用 utf-8**，会抛错或丢字节，必须 `readFileSync(path, null)` 拿 `ArrayBuffer` 再按字节比对。
- **`useLegacyPackaging true` 压缩 `.so` 后，清单里不能再写 `extractNativeLibs="false"`**，否则运行时会找不到库。
- **`uni-modal` 之类的模块被裁剪掉会报「模块不存在，请重新打自定义基座」**，AAR 白名单要跟功能同步维护。
- **Android 11+ 写公共 Download 目录需要「所有文件访问权限」**，而 `uni.openAppAuthorizeSetting` 只能跳到应用详情页。最后改用 `MediaStore.Downloads`，不需要任何存储权限。

---

## 功能

- **记账**：支出 / 收入 / 转账三种类型；自绘数字键盘支持 `+ - × ÷` 表达式；金额、备注、日期时间、账户、分类一次填完。
- **快捷记账**：长按悬浮按钮弹出近半年高频二级分类（药丸按钮），选中直接带入记账页；数量可配置 5–8 个（我的 → 系统配置）。
- **账户**：多账户、账户组、余额直接编辑（可选择是否生成账单）、账户详情页查看该账户收支与转账明细。
- **转账**：只调整两个账户余额，不计入收支统计；支持点击编辑、滑动删除、一键交换转出/转入账户。
- **分类**：一级 / 二级两级分类，记账页内可直接新增或长按删除。
- **预算**：月度预算与进度提示。
- **待报销**：标记待报销支出，报销入账后状态流转，统计时自动剔除。
- **统计**：按类型、分类、账户查看月度收支明细。
- **数据管理**：账单文件导入 / 切换 / 导出、清空数据、操作日志。

---

## 数据库与版本迁移

用 `PRAGMA user_version` 做版本号，当前 `DB_VERSION = 1`。

打开数据库的流程固定为：

```
读 user_version
  → 低于当前版本：逐个版本执行 MIGRATIONS[n]（事务内）
  → 迁移前自动备份，失败回滚并恢复备份
  → validateSchema() 校验必需的表和列
  → 校验不通过直接抛错，拒绝以半损坏状态启动
```

导入外部账单文件时，会先检查文件版本：高于当前 App 版本直接拒绝，避免旧版本打开新结构后写坏数据。

所有迁移 SQL 都是幂等的（`CREATE TABLE IF NOT EXISTS`、`ADD COLUMN` 重复时报错会被忽略），所以中途失败重跑不会二次破坏。

---

## 开发与打包

### 只改 UI / 业务

用 HBuilderX 打开 `xhb-uniapp/`，直接运行到手机标准基座即可，改完即时生效。

### 出 APK

1. HBuilderX → 发行 → 原生 App 本地打包 → 生成本地打包 App 资源，产出到 `xhb-uniapp/unpackage/resources/app-android/__UNI__54DFBFA/`；
2. 双击 `scripts/copy_assets.bat`，把资源同步到 `xhb-android/app/src/main/assets/apps/__UNI__54DFBFA/`（脚本会先清空旧目录再复制，可重复执行）；
3. Android Studio 打开 `xhb-android/`，构建 `assembleRelease`。

命令行构建（注意两个环境变量）：

```bash
cd xhb-android

# DCloud 的 UTS 插件要求 Java 21；系统默认 JDK 17 会报 UnsupportedClassVersionError
export JAVA_HOME="/path/to/jdk-21"

# 如果 GRADLE_USER_HOME 指向只读目录，需要覆盖成可写目录
export GRADLE_USER_HOME="$HOME/.gradle"

./gradlew :app:assembleRelease
```

产物：`app/build/outputs/apk/release/app-release.apk`。

### 签名

`app/build.gradle` 从 `xhb-android/signing.properties` 读取密钥信息，自动给 release 包签名（v1 + v2）。密钥库和密码文件都在 `.gitignore` 里，**不入库，必须自己离线备份**——丢了就没法给已安装用户做同签名覆盖升级。

文件缺失时 release 会退化成未签名包，不会阻断 debug 构建。debug 包带 `.debug` 后缀，可以和正式包共存、数据互不影响。

### 包体优化

只保留 `arm64-v8a`，`resConfigs` 只留中文和 xxhdpi，`.so` 用 `useLegacyPackaging` 压缩，运行时 AAR 由 `tools/trim-runtime-aar.py` 裁掉 `prefab/` 和 32 位架构，构建时再清理官方 demo 资源。release 包约 22 MB。

---

## 数据存放

| 内容 | 位置 |
| --- | --- |
| 数据库 | `/sdcard/Android/data/<包名>/files/xiaohebao.db` |
| 代码包（仅 debug 运行态） | `/data/data/<包名>/apps/__UNI__54DFBFA/www/` |
| 本地配置（如快捷分类数量） | 内置沙盒 storage |

Android 11+ 在系统文件管理器里看不到 `/Android/data/`，属于系统限制。要取数据库有两个办法：

- **App 内导出**：「我的 → 导出账单」，通过 `MediaStore.Downloads` 写到 `Download/小何包`，不需要存储权限，文件管理器可见；
- **ADB**：`adb pull /sdcard/Android/data/<包名>/files/xiaohebao.db`（debug 包还可以用 `run-as` 进内置沙盒）。

---

## 开发约定

- 文件系统、SQLite、原生模块相关的改动，**必须在真机验证**，不能只看代码合理。
- 报错先定位根因，再改代码；不接受「加个 try/catch 先跑起来」。
- 本地存储统一走 `common/storage.ts` 的读写封装，不直接调 `uni.getStorageSync`——脏数据会让页面直接闪退。
- 建目录统一走 `ensureDir()`，写文件前先确保父目录存在。
- 数据库结构变更必须新增一个 `MIGRATIONS[n]`，不允许直接改建表 SQL 了事。
