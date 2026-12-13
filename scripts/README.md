# scripts

仓库级的本地辅助脚本。根目录下的临时 `.bat` / `.sh` / `.ps1` 已被 `.gitignore` 排除，需要长期使用的脚本请放进这里。

## copy_assets.bat

把 HBuilderX 生成的 uni-app x 资源同步到 Android 工程，供 Android Studio 打包。

**用法**：HBuilderX「发行 → 原生 App 本地打包 → 生成本地打包 App 资源」之后，双击运行即可（脚本内部会先 `cd` 到仓库根目录，从哪里启动都行）。

**做了什么**：

1. 检查源目录 `xhb-uniapp/unpackage/resources/app-android/__UNI__54DFBFA` 是否存在；
2. 删除目标目录 `xhb-android/app/src/main/assets/apps/__UNI__54DFBFA`；
3. 用 `robocopy` 重新复制。

可重复执行。目标目录被 Android Studio 占用时会报错退出，关掉 AS 再跑一次即可。

> 脚本里的提示信息刻意用英文：`.bat` 文件的中文在 cmd 下会因 UTF-8 / GBK 编码不一致变成乱码甚至解析失败。
