# 简历上传页面

按题目提供的 [Figma 设计](https://www.figma.com/design/D0jjN7Twkq0DGm3ZJvQabz/?node-id=0-1) 实现的静态页面，使用原生 HTML、CSS 和 JavaScript。支持文件选择、拖放、文件名显示、错误提示和完成反馈，无构建步骤。

## 运行

直接双击 [index.html](index.html)，不需要安装依赖或连接网络。也可以在本目录启动本地静态服务：

```sh
python -m http.server 8765 --bind 127.0.0.1
```

访问 <http://127.0.0.1:8765>，按 Ctrl+C 停止服务。

## 功能与题目对应

| 题目要求 | 实现 |
| --- | --- |
| 页面结构与布局 | 左侧介绍和插画，右侧上传卡片、操作按钮与进度条 |
| 样式还原 | 按 1920 × 1080 原稿实现字体、配色、间距、圆角、阴影、图标和上传区虚线 |
| HTML 语义与清晰结构 | 使用 main、section、标题、form、label、原生按钮、有序列表和 dialog，样式与脚本分离 |
| 基本交互 | 点击上传区打开选择器；按钮具有 hover/active 状态；处理文件校验、移除、取消和错误恢复 |
| 响应式 | 不大于 800 px 时上下排列；801–1100 px 使用两列适配；更宽时按原画布比例缩放并保留最小字号 |
| 文件名显示 | 选择后显示文件名和容量，替换或移除时同步更新 |

单次接受一个非空 PDF、DOC 或 DOCX 文件，最大 10 MiB。文件扩展名检查仅用于本地交互，不验证文件内容。取消选择保留原文件；非法文件阻止完成，并可通过“Skip resume”显式跳过。没有选择文件时，“Finish”显示跳过结果；“Last step”说明本项目只实现当前页面。

页面不上传、存储或解析简历。测试可使用 [合成 PDF](qa/sample-resume.pdf) 和 [非法格式样例](qa/invalid.txt)。

## 设计与资源

原稿测量值和需求映射见 [FIGMA_SPEC.md](FIGMA_SPEC.md)。移动布局隐藏装饰插画；桌面通过 CSS 裁剪含透明留白的原 PNG，未修改素材字节。

- 插画 PNG 与云图标 SVG 来自题目 Figma 的官方界面下载或导出，来源与校验值见 [FIGMA_SPEC.md](FIGMA_SPEC.md)，图标与画布导出另有 [来源记录](assets/figma-sources.json)；画布参考图为 [4 倍导出 JPG](qa/figma-reference.jpg)。
- Inter 字体本地加载，来自官方仓库 v4.1，附 [来源与校验值](assets/fonts/source.json) 和 [SIL Open Font License 1.1](assets/fonts/OFL.txt)。
- 字体许可仅适用于字体；设计、插画与图标保留原权利。

页面保留原稿浅灰文字和浅蓝按钮白字，不宣称 WCAG AA 对比度达标或已通过完整无障碍审计。

## 验证

```sh
node qa/verify_frontend.mjs
```

已记录 **23 / 23** 项状态检查通过，覆盖文件选择/替换、取消、移除、格式与容量边界、拖放、错误恢复、跳过、完成和文件名按纯文本显示。[结果 JSON](qa/interaction-results.json) 包含源码哈希。运行上述命令会更新这份结果文件。

测试在 Node vm 中执行实际 app.js，使用 DOM 和文件选择器模拟对象，不能替代真实浏览器测试。已完成的 Edge 人工检查包括选择器、键盘焦点、完成弹窗、非法文件恢复，以及 320/375/400/800/801/1101/1920 px 布局；[桌面截图](qa/desktop-1920-v3.png) 与 [手机宽度截图](qa/mobile-375-v3.png) 来自设备仿真。

未完整验证其他浏览器、真实手机、真实文件拖放、读屏输出或所有长文件名排版；截图和目视比对也不代表逐像素一致。
