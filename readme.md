# 小何包（分厘记账）

简单、纯粹、仅保存在本机的个人记账应用。每一分，都有迹可循。

- AppID：`__UNI__54DFBFA`
- 当前版本：`1.0.0`（versionCode 100）
- 技术栈：uni-app x（Vue 3 / Vapor，`.uvue` + TypeScript）、uni-sqlite
- 数据存储：本地 SQLite 数据库 `xiaohebao.db`，不注册账号、不上传账单、不接入云端统计

## 功能特性

- **收支记账**：支出 / 收入 / 转账三种记账模式，金额支持 `+ - × ÷` 表达式计算，可记录分类、账户、日期时间和备注，支持编辑、复制与删除。
- **账户管理**：支持一级账户（分组）与二级账户（实际记账账户），可自定义余额、调整余额、查看账户明细与转账记录；转账只调整账户余额，不计入收支统计。
- **分类管理**：内置餐饮、交通、购物、居住等常用支出分类及工资、奖金等收入分类，支持一级 / 二级分类的新增、改名、排序与删除。
- **月度预算**：按月份设置预算，首页实时展示已用额度、剩余额度与超支提醒。
- **收支统计**：按日 / 月查看收支趋势，按一级 / 二级分类查看支出构成或收入来源，支持账单明细搜索。
- **待报销管理**：支出可标记为「待报销」，在待报销页面选择收款账户确认报销；待报销和已报销记录均不计入收支统计。
- **数据管理**：支持账单文件导入、切换、删除与自动备份，切换失败会回滚；可将账单导出到手机 `Download/小何包` 目录，也支持清空账单。
- **本地与隐私**：所有账目仅存于应用本机，支持系统亮色 / 暗色模式（通过 CSS 变量与 `@media (prefers-color-scheme: dark)` 适配）。

## 开发环境

- [HBuilderX](https://www.dcloud.io/hbuilderx.html) 3.99 及以上版本（`package.json` 中 `engines.HBuilderX ^3.99`）
- 按仓库约定，分支与 HBuilderX 版本对应关系见 [`分支及 tag 与 HBuilder 版本对应关系.md`](./分支及%20tag%20与%20HBuilder%20版本对应关系.md)：
  - `master` 对应 HBuilderX 正式版
  - `alpha` 对应 HBuilderX Alpha 版
  - `dev` 对应 HBuilderX 内部 dev 版

## 本地运行

1. 使用 HBuilderX 打开项目根目录。
2. 在 `manifest.json` 中确认 AppID、`versionName`、`versionCode` 及目标平台配置。
3. 通过 HBuilderX 的运行菜单将项目运行到手机或模拟器；主要目标平台为 App-uvue（Android / iOS / 鸿蒙）。
4. 首次启动时会自动加载 `uni_modules/uni-sqlite` 原生库并初始化本地数据库。

项目不依赖 npm 第三方包，`package.json` 仅提供提交检查脚本。

## 目录结构

| 路径 | 说明 |
| --- | --- |
| `pages/ledger/` | 业务页面：首页、统计、账户、我的、记一笔、预算、分类、账户详情、账单切换、待报销管理 |
| `components/` | 公共组件，例如账单记录列表 `ledger-record-list` |
| `common/ledger/` | 记账核心：`model.ts` 定义数据类型、默认分类 / 账户及金额工具；`database.ts` 封装 SQLite 初始化与全部数据读写 |
| `common/uni.css`、`common/cssvar.css`、`uni.scss` | 全局样式与主题变量 |
| `uni_modules/uni-sqlite` | SQLite 原生插件依赖 |
| `static/`、`package/` | 图标、启动图等静态资源 |
| `nativeResources/`、`harmony-configs/`、`wxcomponents/` | 各平台原生配置与资源 |
| `git-hooks/check-commit.cjs` | 提交分支检查脚本 |
| `pages.json`、`manifest.json`、`theme.json` | 页面路由、应用配置与主题配置 |

## 页面一览

| 页面 | 路径 | 主要用途 |
| --- | --- | --- |
| 首页 | `pages/ledger/home.uvue` | 月度收支概览、预算进度、最近账单 |
| 账户 | `pages/ledger/accounts.uvue` | 账户分组、余额与账户详情入口 |
| 统计 | `pages/ledger/stats.uvue` | 收支趋势、分类占比与账单明细 |
| 我的 | `pages/ledger/profile.uvue` | 数据管理入口、导出 / 清空账单 |
| 记一笔 | `pages/ledger/edit.uvue` | 新增或编辑支出、收入、转账 |
| 月度预算 | `pages/ledger/budget.uvue` | 设置指定月份预算 |
| 分类管理 | `pages/ledger/categories.uvue` | 维护收支分类 |
| 账户详情 | `pages/ledger/account-detail.uvue` | 单账户余额、账单与转账记录 |
| 账单切换 | `pages/ledger/database.uvue` | 导入、切换、删除账单文件并查看切换日志 |
| 待报销管理 | `pages/ledger/reimbursement.uvue` | 查看待报销支出并确认报销 |

## 数据与安全

- 数据库文件为 `xiaohebao.db`，旧版 `fenli_ledger.db` 会在首次启动时自动迁移。
- 账单导入前会自动备份当前账单，校验通过后才替换；失败时回滚。
- 卸载应用或清理应用数据前，请先通过「我的 → 导出账单」备份数据库。
- 应用声明不采集数据、不含广告；完整说明参见 [`privacy.md`](./privacy.md)。

## 提交规范

仓库约定仅 `dev` 分支创建新的提交，`master` 与 `alpha` 分支仅通过 cherry-pick 或 merge 同步；详见 [`代码提交说明.md`](./代码提交说明.md)。如需启用提交检查：

```bash
npx husky@9.0.11
```

启用后，直接向 `master` 或 `alpha` 提交非 merge 类型的 commit 会被 `git-hooks/check-commit.cjs` 拒绝。

## 其他文档

- [`changelog.md`](./changelog.md)：版本变更记录
- [`暗黑模式适配规范.md`](./暗黑模式适配规范.md)：主题变量与暗黑模式适配规则
- [`自动化测试说明.md`](./自动化测试说明.md)：页面截图对比测试与自动化脚本说明
- [`鸿蒙新用户指引.md`](./鸿蒙新用户指引.md)：鸿蒙平台接入指引
- [`pages.json更新说明.md`](./pages.json更新说明.md)：页面配置变更说明

## 许可证

MIT
