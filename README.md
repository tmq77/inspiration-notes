# 灵感 · Inspiration Notes

Windows 优先的离线 Markdown 桌面应用。一个项目对应一个真实文件夹；笔记不导入数据库，也不会被搬到另一个目录。

## V0.1

- 打开已有文件夹作为项目，在项目之间切换。在左侧目录树新建文件夹或 `.md`。
- 所见即所得编辑，或切换成左侧 Markdown 原文、右侧实时预览。
- 原地保存（`Ctrl+S` / `⌘S`）。切换编辑模式不会自动写回原文件。发现外部修改时，保留当前草稿并允许另存副本。
- 支持项目内相对路径的常见光栅图片，以及项目内 Markdown 相对链接。网络资源不加载。
- Markdown 源文使用 UTF-8。视觉模式无法安全往返的笔记可在双栏继续编辑。首版没有目录全文搜索、同步或插件。

## 开发与打包

要求 Node.js 22.12 或更高的兼容 LTS 版本。安装依赖需要联网；应用运行不需要联网。

```sh
npm ci
npm test
npm start
```

`npm run pack:win` 在 `release/` 生成 Windows x64 安装包。安装包未配置代码签名。Windows 打包仅在明确授权后手动执行；GitHub Actions 的 Windows package 不会随推送触发。macOS 尚未发布。

## 验证

```sh
npm test
npm run build
npx playwright install chromium
npm run test:ui
```

自动测试覆盖真实临时目录、文件冲突、项目隔离，以及构建后编辑界面的两种模式。首次在 Windows 安装时，建议使用测试目录各做一遍：新建目录与笔记、两种模式编辑、模拟外部覆盖、另存副本、切换项目和重新打开笔记。不要用唯一一份重要笔记进行首次验收。
