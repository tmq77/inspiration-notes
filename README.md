# 灵感 · Inspiration Notes

Windows 优先的离线 Markdown 桌面应用。一个项目对应一个真实文件夹；笔记不导入数据库，也不会被搬到另一个目录。

## 当前版本：0.8.3

一个项目对应一个真实文件夹。可在目录树内新建、重命名和移动笔记或文件夹，使用所见即所得或 Markdown 双栏编辑，并保存回原文件。文件重名不会覆盖，移动也不会自动改写旧笔记。两种模式都可粘贴或拖入本地图片，保存时写到笔记同级的 `assets/`。

编辑器支持常用 Typora 风格键位；Ctrl+T 可插入表格，「格式」菜单列出可用操作。

支持文档大纲、Ctrl+F 文内查找、打开加载反馈及每个项目的最后阅读位置恢复。

当前项目支持顶部纸页标签；不同标签可独立编辑，切换项目可保留未保存草稿。左下角打开「设置 → 外观」可切换预设主题，或通过调色盘和 HEX 自定义主色。应用后跨启动保留；原 Markdown 文件不变。

设置中的「笔记排版」提供系统默认、975 圆体 SC、思源宋体 SC，以及正文字号和行距。两款内置字体可离线使用，不需要安装到系统；仅用于笔记可视化正文与预览，代码与 Markdown 源码保留等宽。

编辑区可开启专注模式、选择窄版／标准／宽版，或拖动双栏中间的分隔线；双击分隔线恢复对半。按 Ctrl+,（macOS 上对应 ⌘+,）可打开上次使用的设置页。

Ctrl+P 按当前项目的文件名或相对路径快速打开笔记。支持最近打开、收藏、笔记前进后退、文件树定位和复制 Markdown 笔记链接；右键可在系统文件管理器中显示笔记或文件夹。

每版的范围和验证记录见 [版本迭代记录](CHANGELOG.md)。

## 开发与打包

要求 Node.js 22.12 或更高的兼容 LTS 版本。安装依赖和首次构建需要联网；首次构建从上游取得固定版本的字体原文件并校验 SHA-256，同一份有效缓存后续构建无需重新下载。字体及许可证会随构建输出，应用运行不需要联网。

```sh
npm ci
npm test
npm start
```

`npm run pack:win` 在 `release/` 生成 Windows x64 安装包。安装包未配置代码签名。Windows 打包仅在明确授权后手动执行；GitHub Actions 的 Windows package 不会随推送触发。macOS 尚未发布。

## 内置字体授权

- 975 圆体 SC 400W：[LXGW 官方发布 26.07.26](https://github.com/lxgw/975Yuan/releases/tag/26.07.26) · [原授权文本](public/assets/OFL-975-Yuan-SC.txt)
- 思源宋体 SC（Source Han Serif CN Regular）：[Adobe 官方发布 2.003R](https://github.com/adobe-fonts/source-han-serif/releases/tag/2.003R) · [原授权文本](public/assets/OFL-Source-Han-Serif-CN.txt)

## 验证

```sh
npm test
npm run build
npx playwright install chromium
npm run test:ui
```

自动测试覆盖真实临时目录、文件冲突、项目隔离，以及构建后编辑界面的两种模式。首次在 Windows 安装时，建议使用测试目录各做一遍：新建目录与笔记、两种模式编辑、模拟外部覆盖、另存副本、切换项目和重新打开笔记。不要用唯一一份重要笔记进行首次验收。
