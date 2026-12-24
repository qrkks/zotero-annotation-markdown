# Documentation

English | [简体中文](#简体中文)

## English

- [User guide](en/user-guide.md)
- [Architecture and file map](en/architecture.md)
- [Development and release](en/development.md)
- [Localization and translation contributions](en/localization.md)
- [Performance diagnostics](en/performance-diagnostics.md)
- [Copyable SVG test samples (English and Chinese)](examples/svg-samples.md)
- [Copyable Mermaid workflow example (English and Chinese)](examples/mermaid-samples.md)
- [Saved SVG validation results](test-evidence/2026-10-10-svg-mvp.md)

### Performance investigations

- [Reader rendering performance: real PDF, MathML, and Rust Worker](test-evidence/2026-12-09-reader-rendering-performance.md#english-summary)
- [Document-opening acceleration: deferred experiment and preserved tests](performance-investigations/2026-10-14-reader-startup-deferred.md)
- [Large Reader startup: progressive rendering assessment (English and Chinese)](performance-investigations/2026-10-13-reader-startup-assessment.md)
- [Reader startup fixes and repeat-test decision (English and Chinese)](performance-investigations/2026-10-14-reader-startup-fixes.md)
- [Native annotation row lazy rendering: upstream handoff](performance-investigations/2026-09-30-native-row-lazy-upstream-handoff.md)
- [Large annotation-sidebar filter clearing](performance-investigations/2026-09-29-large-sidebar-filter-clear.md)
- [Large ebook annotation-sidebar startup](performance-investigations/2026-09-29-large-ebook-sidebar-startup.md)

The English pages are the source of truth for release and developer documentation. When behavior changes, update the English page and its matching `zh-CN` page in the same pull request whenever possible. Matching translations use the same filename under both locale directories.

## 简体中文

- [使用指南](zh-CN/user-guide.md)
- [架构与文件职责](zh-CN/architecture.md)
- [开发与发布](zh-CN/development.md)
- [本地化与翻译贡献](zh-CN/localization.md)
- [性能诊断](zh-CN/performance-diagnostics.md)
- [可直接复制的 SVG 测试样例（中英双语）](examples/svg-samples.md)
- [可直接复制的 Mermaid 研究流程样例（中英双语）](examples/mermaid-samples.md#简体中文)
- [已保存的 SVG 验证结果](test-evidence/2026-10-10-svg-mvp.md)

### 性能调查记录

- [Reader 标注渲染性能：真实 PDF、MathML 与 Rust Worker](test-evidence/2026-12-09-reader-rendering-performance.md#简体中文)
- [文件打开加速：独立分支与暂缓发布决定](performance-investigations/2026-10-14-reader-startup-deferred.md)
- [超大批注 Reader 启动：渐进渲染评估（中英双语）](performance-investigations/2026-10-13-reader-startup-assessment.md)
- [Reader 启动修复与重复测试决策（中英双语）](performance-investigations/2026-10-14-reader-startup-fixes.md#简体中文)
- [原生标注行懒加载：上游沟通资料](performance-investigations/2026-09-30-native-row-lazy-upstream-handoff.md)
- [超大标注侧栏取消标签筛选](performance-investigations/2026-09-29-large-sidebar-filter-clear.md)
- [超大标注电子书首次打开](performance-investigations/2026-09-29-large-ebook-sidebar-startup.md)

英文页面是发布和开发文档的基准版本。功能行为发生变化时，应尽量在同一个拉取请求中同步更新英文页面和对应的 `zh-CN` 页面；两种语言使用相同文件名来建立对应关系。
