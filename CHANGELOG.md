# Changelog

## Unreleased

## 0.16.5 - 2026-12-24

### Fixed

- Allow installation on Zotero 11.0.x while retaining Zotero 9 and 10 support (#7).
- Show enlarged diagrams when the Zotero 11 Reader keeps the viewer frame on about:blank.
- Respect read-only annotations and recover edits when the Reader replaces an annotation row.
- Update DOMPurify to 3.5.2.

## 0.16.4 - 2026-10-24

### Added

- Support categorized todo directives such as `t/review:` and `todo/paper/method:`, adding the `todo` root and complete path tags without changing comment source. Multiple directives share deduplicated tags.
- Support static SVG clipping with basic shapes and local `clip-path` references, including rounded variance bars. Preserve clipping geometry and source while rejecting external, mismatched and recursive references.

### Changed

- Make automatic todo adding and cleanup independent, with parallel settings labels. Cleanup removes only tags no longer required by the edited comment. Preserve effective legacy choices on upgrade so previously disabled cleanup does not become active unexpectedly.
- Remove redundant "View larger" buttons below SVG and Mermaid previews. Click the image or focus it and press Enter or Space to open the existing viewer.

### Fixed

- Bundle Reader styles into the plugin script instead of reading them through synchronous XMLHttpRequest at startup, preventing restart failures that leave rendering inactive and the settings pane missing.

### 新增

- 支持 `t/复核:`、`todo/论文/方法:` 等分类待办指令，同时生成 `todo` 根标签和完整路径标签，保留评论源码；多条指令共用的标签自动去重。
- 支持由基本图形和图内 `clip-path` 引用组成的静态 SVG 裁剪，包括圆角方差比例条；保留裁剪几何和原始源码，拒绝外部引用、错误类型目标和循环引用。

### 变更

- 自动添加与自动清理待办标签改为独立控制，使用对称的并列设置名称。清理只移除修改后评论不再需要的旧指令标签；升级时保留旧版实际行为，避免原本被禁用的清理意外生效。
- 移除 SVG、Mermaid 预览下方重复的“放大查看”按钮；点击图片，或聚焦图片后按 Enter、空格，仍可打开原有查看器。

### 修复

- 将 Reader 样式一并打包进插件脚本，避免启动时通过同步 XMLHttpRequest 读取样式而中断，修复重启后渲染失效、设置面板消失的问题。

## 0.16.3 - 2026-10-24

### Added

- Add **Automatically preview image links**, enabled by default, after the SVG and Mermaid options. Turn it off to restore standalone image links and cancel their preview requests. Open sidebar and page-popup previews, IMG labels and outline counts update immediately; explicit Markdown images and source icons retain their existing behavior.
- Add a bilingual project website with copyable examples and release/documentation links, and refresh README screenshots and installation guidance.

### Changed

- Limit automatic image and source-icon previews to four concurrent requests per Reader, reuse repeated URLs, and cancel active/queued work on shutdown. Preview requests are anonymous; images requiring a logged-in session may fall back to their original links.

### Fixed

- Save changed fast-editor drafts before runtime shutdown or disabling rendering. Retain drafts and a retry status when saving fails, including plugin reloads and native comment-row replacement.
- Clean up closed Readers independently, release partially initialized controllers after failed startup, and allow retry without old asynchronous work removing a newer registration.
- Activate experimental native row acceleration when a sidebar opens after the initial startup probes have finished.
- Refresh the TODO cleanup control's enabled state when its parent preference changes externally, preserving the stored choice.

### Security

- Update DOMPurify from 3.4.16 to 3.4.17 and retain the existing final HTML sanitization boundary.

### 新增

- 新增默认开启的 **自动预览图片链接**，位于 SVG、Mermaid 选项之后。关闭后独立图片链接恢复为普通链接，并取消对应预览请求。已打开的侧栏和页内弹窗、IMG 标签及大纲计数立即更新；显式 Markdown 图片和来源图标保持原有行为。
- 新增双语项目官网，提供可复制样例及发布、文档入口，并更新 README 截图和安装指引。

### 变更

- 自动图片和来源图标预览限制为每个 Reader 最多四个请求并发，重复 URL 复用结果，关闭时取消活动及排队任务。预览使用匿名请求，需要登录会话的图片可能回退为原始链接。

### 修复

- 关闭运行时或禁用渲染前保存快速编辑器中已修改的草稿。保存失败时保留草稿和重试提示，覆盖插件重载及原生评论行被替换的情况。
- 独立清理已关闭的 Reader，启动失败后释放部分创建的 controller 并允许重试，避免旧异步流程删除新登记。
- 侧栏在初始启动探测结束后才打开时，仍能激活实验性原生行加速。
- 外部修改父偏好后同步更新 TODO 清理控件的启用状态，并保留存储选择。

### 安全

- 将 DOMPurify 从 3.4.16 更新至 3.4.17，保留最终 HTML 净化边界。

## 0.16.2 - 2026-10-21

### Added

- Add a settings-page language selector with Follow Zotero (default), Simplified Chinese and English. Apply and remember changes immediately within the plugin pane, preserving Zotero's language and other settings.
- Open loaded image-link previews in the existing larger-image viewer with zoom, Fit, panning, keyboard access and Escape to close, independently of SVG/Mermaid settings. Reuse loaded image data and preserve caption links to the original URL, source editing and failed-image fallback.

### 新增

- 新增设置页语言选择，提供跟随 Zotero（默认）、简体中文和 English。选择后立即生效并保存，仅作用于本插件面板，保留 Zotero 的语言及其他设置。
- 已加载的图片链接预览可进入现有大图查看器，支持缩放、Fit、平移、键盘操作与 Escape 关闭，独立于 SVG/Mermaid 设置。复用已加载的图片数据，保留标题链接打开原地址、源码编辑及图片加载失败回退。

### Changed

- Complete the Mermaid project introductions and add copyable English/Chinese workflow examples. Use diagram-neutral default names, viewer controls and image-load messages for the shared SVG/Mermaid preview.
- Separate the highlight and link introductions, link to the supported highlight colors, and explain the markdown-it-attrs convention behind color suffixes such as `{.red}`.

### 变更

- 补齐 Mermaid 项目介绍，新增可直接复制的中英文研究流程样例。SVG/Mermaid 共用预览的默认名称、查看器控件和图片加载提示统一使用通用图表文案。
- 分开介绍高亮与链接，增加可用高亮颜色的文档入口，并说明 `{.red}` 等颜色后缀借用了 markdown-it-attrs 的语法约定。

## 0.16.1 - 2026-10-21

### Security

- Update markdown-it from 14.3.1 to 14.3.3 to fix denial-of-service vulnerabilities in link reference definitions, smart quotes, and inline HTML parsing. ([GHSA-gfr2-rv44-r23c](https://github.com/advisories/GHSA-gfr2-rv44-r23c), [GHSA-r7fv-28h4-cvq7](https://github.com/advisories/GHSA-r7fv-28h4-cvq7), [GHSA-vfgh-jcmw-g37q](https://github.com/advisories/GHSA-vfgh-jcmw-g37q))

### 安全修复

- 将 markdown-it 从 14.3.1 升级到 14.3.3，修复链接引用定义、智能引号及行内 HTML 解析中的拒绝服务漏洞。([GHSA-gfr2-rv44-r23c](https://github.com/advisories/GHSA-gfr2-rv44-r23c)、[GHSA-r7fv-28h4-cvq7](https://github.com/advisories/GHSA-r7fv-28h4-cvq7)、[GHSA-vfgh-jcmw-g37q](https://github.com/advisories/GHSA-vfgh-jcmw-g37q))

### Changed

- Upload only the installable XPI in future releases. Use GitHub’s automatic release-tag ZIP/tar.gz for developer source downloads, retain source identity and license notices in the XPI, and add a direct XPI installation link to release notes.
- Migrate the regression tests, regular Node build and release tools, and preference-pane source to strict TypeScript. Preserve existing preference keys, defaults, and the JavaScript entry points required by Zotero.

### 变更

- 后续发布只上传可安装的 XPI，开发者源码使用 GitHub 自动生成的发布标签 ZIP/tar.gz。XPI 保留源码标识与许可声明，发布说明增加 XPI 直接安装下载链接。
- 将回归测试、常用 Node 构建及发布工具、偏好面板源码迁移为严格 TypeScript。保留原有偏好键、默认值及 Zotero 所需的 JavaScript 入口。

## 0.16.0 - 2026-10-20

### Added

- Add opt-in experimental Mermaid code-block previews using Pele 1.7.0. Support flowchart, sequence, state, class, entity relationship, pie and mindmap diagrams as isolated static SVG images with the existing larger-image viewer. Preserve annotation source and fall back to code on unsupported syntax or resource limits. Include English and Simplified Chinese settings.
- Center diagrams without enlarging small images, and keep their larger-image buttons aligned with annotation text. Distinguish Mermaid source with MERMAID labels and counts in sidebar headers, PDF/EPUB pages and outlines; combine mixed image types without counting generated Mermaid again as SVG.

Enable **Render Mermaid diagrams (Experimental)** in the add-on's settings to try it. Mermaid preview is off by default and independent of raw SVG support. See the [supported Mermaid subset and limits](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.16.0/docs/en/user-guide.md#mermaid-diagrams-experimental).

### 新增

- 新增默认关闭的 Mermaid 代码块实验预览，使用 Pele 1.7.0。流程图、时序图、状态图、类图、实体关系图、饼图和思维导图以隔离的静态 SVG 图片显示，复用现有大图查看器。保留批注源码，不支持的语法或超出资源限制时回退代码。设置包含英文和简体中文。
- 图表居中，小图保持生成尺寸，大图按钮与批注正文左边缘对齐。在侧栏标题、PDF/EPUB 页面和大纲中以 MERMAID 标签与计数区分 Mermaid 源码；多种图片类型合并显示，不把生成的 Mermaid 重复计入 SVG。

在插件设置中开启 **渲染 Mermaid 图表（实验性）** 即可试用。Mermaid 预览默认关闭，与原始 SVG 支持独立控制。详见 [Mermaid 支持范围与限制](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.16.0/docs/en/user-guide.md#mermaid-diagrams-experimental)。

### Changed

- License the current project under GNU AGPL version 3 or any later version (`AGPL-3.0-or-later`). Preserve the MIT grants for previously published releases through v0.15.4. Keep license notices in newly built XPI packages and distribute the matching project and dependency source snapshot as a separate ZIP alongside the XPI, identified by SHA-256 in `SOURCE.txt`.

### 变更

- 当前项目改用 GNU AGPL 第 3 版或任何后续版本（`AGPL-3.0-or-later`）。保留已发布的 v0.15.4 及更早版本的 MIT 授权。此后构建的 XPI 保留许可声明，对应的项目与依赖源码快照作为独立 ZIP 与 XPI 一起提供，由 `SOURCE.txt` 中的 SHA-256 标识。

## 0.15.4 - 2026-10-18

### Fixed

- Stop the previous plugin runtime before repeated initialization, preventing overlapping sidebar/popup outlines and duplicate Reader listeners and observers. Preserve saved outline expansion and annotation source.
- Toggle the outline's visible state when another Reader has changed the shared expansion preference, so the first click always opens or closes the current panel.
- Record the plugin version, lifecycle reason and whether an existing runtime was replaced in startup diagnostics. Add regression coverage for repeated initialization before and after Reader startup completes, with the outline initially open or closed.

If the outline is already stuck open, restart Zotero once after updating to clear duplicate runtimes left by an earlier version.

### 修复

- 重复初始化前先停止旧插件实例，避免侧栏和页面批注弹窗的大纲重叠，以及 Reader 监听器、观察器重复注册。保留记忆的大纲展开状态和批注源码。
- 其他 Reader 改变共享展开偏好后，仍按当前面板的显示状态切换大纲，确保首次点击即可展开或收起。
- 启动诊断日志记录插件版本、生命周期原因，以及是否替换已有实例。新增回归测试，覆盖 Reader 启动完成前后重复初始化、大纲初始展开或关闭的情况。

如果大纲已出现无法收起的情况，更新后请重启一次 Zotero，清除旧版本残留的重复实例。

## 0.15.3 - 2026-10-17

### Fixed

- Open supported `zotero://` links from sidebar and page-popup Markdown previews through Zotero's internal navigation when Weavero is unavailable or throws synchronously. This avoids the external protocol path that can fail to locate PDF annotations on Windows. Keep Weavero priority, external-link behavior, and the launcher fallback when the internal entry point is unavailable or throws synchronously. ([#4](https://github.com/qrkks/zotero-annotation-markdown/issues/4))

### Added

- Preview standalone image links in sidebar and page-popup comments, including supported raster image extensions and OpenAI `static-rsc` image URLs. Keep the original caption link, load images lazily through a bounded memory cache, and retain the link when loading fails. Stored Markdown is unchanged and no attachment is created.
- Render supported Google source-icon links as compact favicons, with a following short source name on the same line. Failed icons retain their original link text.
- Show **IMG**, **SVG**, or **IMG · SVG** labels beside supported page annotation icons and in sidebar headers, with Chinese/English hover hints for separate image and SVG totals. Outline labels count each section's own images. Labels preserve native pointer behavior, and source icons do not contribute to counts.
- Refresh the SVG documentation with an SVD example and updated screenshots.

### 修复

- 侧栏和页面批注弹窗的 Markdown 预览中，受支持的 `zotero://` 链接在 Weavero 不可用或同步抛错时改用 Zotero 内部入口跳转，避开 Windows 下可能无法定位 PDF 批注的外部协议路径。保留 Weavero 优先级、外部链接行为，以及内部入口不可用或同步抛错时的启动器回退。([#4](https://github.com/qrkks/zotero-annotation-markdown/issues/4))

### 新增

- 侧栏和页面批注弹窗现在可预览独占段落的图片链接，包括受支持的位图扩展名和 OpenAI `static-rsc` 图片地址。保留原始说明链接，通过有容量限制的内存缓存惰性加载，加载失败时仍保留链接。保存的 Markdown 不变，也不创建附件。
- 将受支持的 Google 来源图标链接显示为紧凑的站点图标，后续简短来源名称可显示在同一行；图标加载失败时保留原始链接文字。
- 在受支持的页面批注图标旁和侧栏标题中显示 **IMG**、**SVG** 或 **IMG · SVG** 标记，悬停时按界面语言分别提示图片与 SVG 数量。大纲标记统计各节自身的图片。标记保留原生指针行为，来源站点图标不计入数量。
- 用 SVD 示例和新截图更新 SVG 使用文档。

## 0.15.2 - 2026-10-17

### Fixed

- Recognize consecutive sibling headings starting with `1 Title`, `2 Title` as authored numbering in smart outline numbering, avoiding duplicate prefixes in sidebar and popup outlines. Preserve group-wide suppression, original headings, and conservative handling of isolated numbers, years, decimals, code and formulas.

### 修复

- 智能大纲编号现在可识别同一父级下以 `1 标题`、`2 标题` 开始的连续同级编号，避免侧栏与 popup 大纲重复补号。沿用整组避让，保留原始标题，并继续保守处理孤立数字、年份、小数、代码和公式。

## 0.15.1 - 2026-10-16

### Fixed

- Fix stale sidebar previews after editing a page popup while the sidebar shows the document outline or tags. Returning to annotations now refreshes the changed comment, including delayed native text updates and lazy rendering without another visibility callback.

### SVG previews

- Render diagrams styled with simple element selectors such as `text`, `tspan`, `rect` and `path`, alongside class rules and mixed comma groups. Class selectors take precedence; existing resource and complexity limits still apply.
- Support bounded `rx` and `ry` styles on rectangles so common rounded-box diagrams render correctly.
- Use root `role="img"`, `aria-label`, `aria-labelledby` and `aria-describedby` metadata for preview alternative text and descriptions, including the larger-image viewer. References must remain local to the SVG.
- Show a passive **SVG** marker beside supported page annotation icons and in sidebar annotation headers when a comment contains a renderable diagram. Markers follow comment changes and the SVG rendering setting; page popups do not add another marker.

### 中文

#### 修复

- 修复侧栏处于目录或标签页时，在页面 popup 修改评论并保存后，切回标注页仍显示旧预览的问题。现在会刷新发生变化的评论，并处理原生文本延迟更新、惰性渲染未再次触发可见性回调的情况。

#### SVG 预览

- 在类规则和混合逗号分组之外，支持使用 `text`、`tspan`、`rect`、`path` 等简单元素选择器设置样式的图示。类选择器优先，继续沿用现有资源与复杂度限制。
- 支持矩形上的受限 `rx`、`ry` 圆角样式，使常见圆角框图正确渲染。
- 将根元素上的 `role="img"`、`aria-label`、`aria-labelledby`、`aria-describedby` 元数据用于预览图片的替代文本和描述，大图查看器也保留这些说明；引用必须位于同一 SVG 内。
- 评论包含可渲染图示时，在受支持的页面标注图标旁及侧栏标注标题中显示不响应点击的 **SVG** 标记。标记跟随评论变化与 SVG 渲染开关更新，页面 popup 不重复添加标记。

SVG rendering remains experimental and off by default; stored source is preserved. / SVG 渲染继续保持实验性、默认关闭，并保留保存的源码。See the [SVG user guide](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.15.1/docs/en/user-guide.md#svg-diagrams-experimental).

## 0.15.0 - 2026-10-14

This release improves SVG preview compatibility and explains partial rendering,
adds configurable outline numbering, and updates MathML and tag-filter settings.
SVG rendering and tag-filter acceleration remain experimental and off by default.

### SVG rendering

- Support restricted `font` shorthand in simple class rules, including optional style/weight, a numeric size and a font-family list. For example, `font: bold 24px "Microsoft YaHei", sans-serif` can now render. Preview expansion preserves declaration order, inheritance and normal style/weight resets; unsupported shorthand forms still show source.
- Use three outcomes: **complete preview**, **compatibility preview with a persistent warning**, and **source fallback with a reason**. Simple keyword values of `text-rendering`, `shape-rendering` and `cursor` may be omitted from presentation attributes or supported class rules. The warning lists the omitted properties and total count, and remains visible in **View larger**; text and edge appearance may differ.
- Keep unsupported geometry, transforms, fonts, references, malformed CSS and unsafe content on source fallback. Original declarations, including unused or omitted ones, still pass the existing resource and complexity checks. Scripts, external resources and arbitrary drawing elements are not allowed by the compatibility path.
- Keep stored Markdown/SVG unchanged. Only the isolated preview copy is normalized and sanitized; image-loading failure reveals source fallback. SVG rendering remains **Experimental**, off by default, and uses the existing static-image viewer. See the [supported SVG subset](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.15.0/docs/en/user-guide.md#svg-diagrams-experimental).

### Floating outline numbering

- Add **Show heading numbers** beneath **Floating Outline**, off by default, for sidebar and popup outlines. Numbers follow heading depth, including leading subheadings and missing parent levels. A leading group of level-two headings can use `1.1–1.4`, with the following level-one heading starting at `2`; no synthetic outline entries or source edits are added.
- Add the nested **Respect existing numbering** option, on by default. Clear Chinese or Arabic ordinals suppress automatic prefixes for their entire sibling group and all descendants, including earlier siblings. For example, an authored `五、` keeps its descendants from receiving a conflicting computed `6.1`. Other groups may still receive automatic numbers. English ordinals are outside this rule.
- Disable the smart option for uniform hierarchical numbering. Open Readers update immediately; source headings, math and outline expansion are preserved. Turning off numbers or the outline retains the saved child settings.

### Settings and tag-filter acceleration

- Remove **Experimental** from the native MathML output choice. **KaTeX HTML + MathML** remains the default; choosing native MathML retains the notice about possible spacing, height and font differences. Saved choices and formula source are preserved.
- Keep **Accelerate clearing tag filters in very large annotation lists (Experimental)** off by default. Enable it before filtering a fully loaded list. It requires exact cached heights for at least 100 unselected rows and now checks Reader compatibility instead of requiring Zotero 10.0.3. Unsupported Readers or missing caches use the native list; initialization failures clean up partial hooks.
- Tag-filter acceleration applies to restoring an existing filtered list. **Document-opening acceleration is excluded from this release** and retained on [`qrkks/reader-startup-experiment`](https://github.com/qrkks/zotero-annotation-markdown/tree/qrkks/reader-startup-experiment) for later discussion. Its [assessment and test records](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.15.0/docs/performance-investigations/2026-10-14-reader-startup-deferred.md) remain available.

### Maintenance

- Add css-tree's CSS parser/walker for SVG declarations and structured complete/compatibility/fallback diagnostics, while retaining DOMPurify as the final sanitization boundary.
- Update the locked transitive `source-map-js` dependency from 1.2.1 to 1.2.2 to resolve GHSA-68fv-2mgg-jv7q and restore the production-dependency CI audit.

### 中文

本次改进 SVG 预览兼容性及分级降级提示，新增可配置的大纲编号，并调整 MathML 和标签筛选设置。SVG 渲染与标签筛选加速继续保留实验性标签，默认关闭。

#### SVG 渲染

- 支持简单类规则中的受限 `font` 简写，包括可选字形/字重、数值字号和字体族列表。例如 `font: bold 24px "Microsoft YaHei", sans-serif` 现在可以渲染。仅在预览副本中展开，遵循声明顺序、继承以及字形/字重的默认值重置；不支持的简写仍显示源码。
- 渲染分为 **完整预览**、**持续显示提示的兼容预览**、**带原因的源码回退**。表现属性或受支持类规则中的 `text-rendering`、`shape-rendering` 和 `cursor` 只有值为简单关键字时才可省略。提示列出省略的属性及总次数，**View larger（放大查看）** 中继续显示；文字和边缘外观可能有所不同。
- 不支持的几何、变换、字体、引用、格式错误的 CSS 和危险内容仍回退为源码。所有原始声明，包括未使用和被省略的声明，仍须通过现有资源与复杂度限制。兼容路径不放行脚本、外部资源或任意绘图元素。
- Zotero 保存的 Markdown/SVG 原文保持不变，只对隔离的预览副本进行规范化和清理；图片加载失败时显示源码回退。SVG 继续保留 **实验性** 标签、默认关闭，沿用静态图片查看器。详见[支持的 SVG 子集](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.15.0/docs/zh-CN/user-guide.md#svg-示意图实验性)。

#### 悬浮大纲编号

- 在 **悬浮大纲** 下新增默认关闭的 **显示标题序号**，用于侧栏与弹窗大纲。编号按标题深度排列，并处理开头没有父标题的子标题和跳级标题。例如，开头一组二级标题可编号为 `1.1–1.4`，后面的一级标题从 `2` 开始；不增加虚拟大纲条目，也不修改源码。
- 新增下一级 **智能避让已有序号**，默认开启。标题已有明确中文或阿拉伯数字序号时，其整个兄弟组及全部子孙都停止自动补号，包括前面的兄弟标题。例如，手写的 `五、` 不会搭配冲突的自动子编号 `6.1`；其他组仍可自动编号。暂不识别英语序号。
- 关闭智能选项可统一补充层级编号。已打开的 Reader 即时更新，保留源码标题、公式及大纲展开状态；关闭标题序号或大纲时，子选项的保存值继续保留。

#### 设置与标签筛选加速

- 移除原生 MathML 输出选项的 **实验性** 标签，默认仍是 **KaTeX HTML + MathML**；选择原生 MathML 时继续说明公式间距、高度和字体可能有所不同。已有选择与公式源码保留。
- **加速超大批注列表清除标签筛选（实验性）** 继续默认关闭，请在完整加载的列表应用筛选前开启。它要求至少 100 个未选中原生行的精确高度缓存，现改用 Reader 兼容性检查，不再限定 Zotero 10.0.3；Reader 不兼容或缓存缺失时使用原生列表，初始化失败时清理部分启动的挂钩。
- 标签筛选加速用于恢复已经筛选的列表。**文件打开加速不包含在本次发布中**，完整实现保留在 [`qrkks/reader-startup-experiment`](https://github.com/qrkks/zotero-annotation-markdown/tree/qrkks/reader-startup-experiment) 分支，之后再讨论；[评估与测试记录](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.15.0/docs/performance-investigations/2026-10-14-reader-startup-deferred.md) 继续保留。

#### 维护

- 引入 css-tree 的 CSS parser/walker 处理 SVG 声明，提供完整预览、兼容预览和源码回退的结构化诊断，继续由 DOMPurify 执行最终清理。
- 将锁定的间接依赖 `source-map-js` 从 1.2.1 更新至 1.2.2，修复 GHSA-68fv-2mgg-jv7q，并恢复 CI 的生产依赖安全审计。

## 0.14.3 - 2026-10-12

### Fixed

- Render SVG diagrams styled with simple `.class` rules and comma groups, which previously fell back to source code. Support fonts, colors, strokes and local arrow markers in fenced and standalone SVG. Apply stylesheet order and normal inheritance in a preview copy while preserving the original comment; existing SVG and embedded-font limits still apply.

### 修复

- 修复使用简单 `.class` 规则和逗号分组的 SVG 图示回退为源码的问题。围栏和独立裸 SVG 均支持通过这些规则设置字体、颜色、描边及局部箭头；在预览副本中遵循样式表顺序和正常继承，保留原始评论，并沿用 SVG 及内嵌字体限制。

Supported styles and limits / 支持范围与限制：[SVG user guide](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.14.3/docs/en/user-guide.md#svg-diagrams-experimental).

## 0.14.2 - 2026-10-11

### Added

- Preview complete raw SVGs on their own line or lines, including whole SVG comments and consecutive diagrams between Markdown paragraphs. Code fences and blank separators are optional. Use the existing **Render SVG diagrams (Experimental)** option, which remains off by default ([#3](https://github.com/qrkks/zotero-annotation-markdown/issues/3)).
- Keep the original SVG source editable and use the existing static-image validation, safety limits and larger-image viewer. Inline SVG, SVG in lists or blockquotes, and HTML-wrapped SVG remain outside this scope; explicit xml/html/text fences still display source.
- Provide [six copyable raw SVG samples and a manual checklist](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.14.2/docs/examples/svg-raw-samples.md), alongside the existing fenced samples and persisted regression tests.

### Fixed

- Keep the SVG viewer hidden until its final document and image are ready, avoiding a flash on first opening.

### Changed

- Clarify that automatic todo tagging adds a tag to the entire annotation when its saved comment contains a line starting with TODO: or T:. The matching behavior and saved preferences are unchanged.

### 新增

- 支持独立占一行或多行的完整裸 SVG，包括整条评论只有 SVG，以及 Markdown 段落之间连续的多份图示。围栏和空行分隔均可省略；仍由默认关闭的 **渲染 SVG 图示（实验性）** 开关控制（[#3](https://github.com/qrkks/zotero-annotation-markdown/issues/3)）。
- 保留可编辑的原始 SVG 源码，沿用静态图片验证、复杂度限制和大图查看器。暂不支持行内、列表、引用或 HTML 容器中的 SVG；明确标为 xml/html/text 的围栏继续显示源码。
- 提供[六个可复制的裸 SVG 样例和人工测试清单](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.14.2/docs/examples/svg-raw-samples.md)，并保留围栏样例及回归测试。

### 修复

- SVG 查看器等最终文档与图片准备就绪后再显示，消除首次打开时的闪烁。

### 变更

- 明确 todo 标签是自动添加到整条批注：保存的评论中只要有一行以 TODO: 或 T: 开头即可触发。匹配规则和已保存的设置保持不变。

## 0.14.1 - 2026-10-11

### Added

- Click an SVG image to open its larger-image viewer in the annotation sidebar or a page popup, with a zoom-in cursor. Keep **View larger** as a visible button and keyboard entry point; closing the viewer returns focus to that button ([#3](https://github.com/qrkks/zotero-annotation-markdown/issues/3)).
- Edit the source by clicking text or blank preview space outside the SVG image. Right-clicking an SVG image keeps the native context menu available; other Markdown images retain their source-editing behavior.

### 新增

- 在标注侧栏和页内弹窗中，单击 SVG 图片即可打开大图查看器，鼠标显示放大镜光标。保留 **View larger** 按钮供发现功能和键盘操作，关闭查看器后焦点回到该按钮（[#3](https://github.com/qrkks/zotero-annotation-markdown/issues/3)）。
- 点击 SVG 图片外的文字或预览空白区域仍可编辑源码；右键图片可继续使用原生菜单，其他 Markdown 图片保持原有的源码编辑行为。

Try the [six SVG samples and manual checklist](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.14.1/docs/examples/svg-samples.md).

## 0.14.0 - 2026-10-11

### Added

- Add English and Simplified Chinese translations for the settings pane. Group headings, option captions, dropdown choices, and help text follow Zotero's interface language through native Fluent localization.
- Use English fallback when a translation is unavailable. Existing preferences and saved choices are preserved.

### 新增

- 设置页支持英文和简体中文。分组标题、选项标签、下拉菜单及说明通过 Zotero 原生 Fluent 本地化系统，跟随 Zotero 的界面语言显示。
- 没有对应翻译时回退到英文，保留现有设置及已保存的选择。

See the [settings guide](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.14.0/docs/en/user-guide.md#settings).

## 0.13.1 - 2026-10-11

### Added

- Add **− / +**, a current zoom percentage, and a single **Fit** reset button to the SVG larger-image viewer, in both the annotation sidebar and page popups ([#3](https://github.com/qrkks/zotero-annotation-markdown/issues/3)). Fit restores the original size when it fits, or shrinks an oversized diagram to show it completely.
- Zoom with the mouse wheel. The image and viewer grow or shrink together, while controls retain their size. The viewer stops growing at the Reader edges; larger images can be explored by dragging or using scrollbars.

### 新增

- 在侧栏和页内弹窗的 SVG 大图查看器中新增 **− / +**、当前缩放百分比和唯一的 **Fit** 恢复按钮（[#3](https://github.com/qrkks/zotero-annotation-markdown/issues/3)）。图像放得下时恢复原始大小，放不下时缩小到完整显示。
- 支持鼠标滚轮缩放，图片和浮层一起放大或缩小，按钮和文字大小不变。浮层达到 Reader 边界后停止扩大，更大的图片可拖动平移或使用滚动条查看。

Try the [six SVG samples and manual checklist](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.13.1/docs/examples/svg-samples.md). Test results and limitations / 测试结果与适用范围：[SVG viewer validation](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.13.1/docs/test-evidence/2026-10-11-svg-viewer-zoom.md).

## 0.13.0 - 2026-10-10

### Added

- Add optional static SVG previews for `svg` code fences and complete SVG documents in unlabeled code fences. Enable **Render SVG code blocks (Experimental)** in Settings; it is off by default. Original Markdown and SVG source remain editable in Zotero.
- Add **View larger** for viewing the same sanitized image at its intrinsic size, with scrolling, keyboard focus containment and Escape closure.
- Support basic shapes, text, local arrows and gradients, compact paths, copied tag whitespace, and restricted embedded WOFF2 fonts. The five examples supplied in [#3](https://github.com/qrkks/zotero-annotation-markdown/issues/3) pass compatibility checks.
- Provide [six copyable SVG samples and a manual test checklist](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.13.0/docs/examples/svg-samples.md), backed by persisted regression fixtures and validation records.

### Scope

- SVG source is rendered only as a validated image. Unsupported or oversized content falls back to source code. Scripts, general CSS, external resources, embedded HTML and animation remain unsupported. Raw SVG outside code fences remains text.
- Embedded WOFF2 fonts are limited to four faces, 8 KiB per face and 16 KiB total; fonts are not installed or registered in the Reader.

### 新增

- 新增 `svg` 代码围栏和无语言围栏中完整 SVG 文档的静态预览。在设置中开启 **Render SVG code blocks (Experimental)**，默认关闭；Zotero 继续保存可编辑的原始 Markdown 和 SVG 源码。
- 新增 **View larger**，按原始尺寸查看同一张清洗后的图片，支持滚动、键盘焦点限制和 Escape 关闭。
- 支持基本图形、文字、局部箭头和渐变、紧凑路径、复制产生的标签空白及受限内嵌 WOFF2 字体。[#3](https://github.com/qrkks/zotero-annotation-markdown/issues/3) 提供的五个样例已通过兼容验证。
- 提供[六个可复制 SVG 样例和人工测试清单](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.13.0/docs/examples/svg-samples.md)，并保留自动回归样例和验证记录。

### 支持范围

- SVG 仅作为经过验证的图片显示；不支持或超限的内容回退为源码。暂不支持脚本、一般 CSS、外部资源、嵌入 HTML 和动画。代码围栏外的裸 SVG 仍显示为文本。
- 内嵌 WOFF2 限制为最多 4 个字体、单个 8 KiB、合计 16 KiB，不会安装或注册到 Reader。

Test results and limitations / 测试结果与适用范围：[SVG release validation](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.13.0/docs/test-evidence/2026-10-10-svg-release.md).

## 0.12.3 - 2026-10-09

### Changed

- Make the existing sidebar and page-popup Markdown rendering controls independent peers, preserving their saved choices and shared font/math settings.

### Fixed

- Disable formula controls when both Markdown rendering scopes are off. Re-enabling either scope restores the controls with the saved formula choice and output mode.

### 变更

- 将侧栏与页内弹窗的 Markdown 渲染改为平级开关，支持只开启弹窗渲染，并共用字号和公式设置。

### 修复

- 两个 Markdown 渲染都关闭时禁用公式设置；重新开启任一渲染后恢复控件，并保留已有的公式开关和输出方式选择。

Test results and limitations / 测试结果与适用范围：[rendering controls validation](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.12.3/docs/test-evidence/2026-10-09-rendering-controls-release.md).

## 0.12.2 - 2026-10-09

### Fixed

- Avoid showing the previous annotation preview and a temporary popup size when switching page annotations.
- Position formula-heavy popups using their final rendered size before showing them, avoiding a later visible jump.
- Wait for the fast editor's final size before showing a newly opened empty annotation popup.

### 修复

- 修复切换页内标注时短暂显示上一条预览、随后弹窗尺寸变化的问题。
- 公式较多的弹窗在显示前按最终渲染尺寸定位，避免弹出后再次跳动。
- 新打开的空标注弹窗等待快速编辑器尺寸稳定后再显示。

Test results and limitations / 测试结果与适用范围：[popup regression evidence](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.12.2/docs/test-evidence/2026-10-09-popup-release-summary.md).

## 0.12.1 - 2026-10-08

### Fixed

- Initialize page annotation popup rendering when a Reader opens with the annotation sidebar closed, without requiring the sidebar to be opened once first ([#2](https://github.com/qrkks/zotero-annotation-markdown/issues/2)).

### 修复

- 修复批注侧栏关闭时新打开的 Reader 未初始化页面批注弹窗渲染的问题，无需先打开一次侧栏即可渲染弹窗（[#2](https://github.com/qrkks/zotero-annotation-markdown/issues/2)）。

## 0.12.0 - 2026-10-08

### Added

- Add optional native MathML output under **Math rendering** in Settings, marked experimental and off by default. Switching output refreshes open Readers and preserves formula source; native formula spacing and typography may differ.

### Why try native MathML?

Formula-heavy annotations can render with less work and less generated markup when Zotero lays out MathML directly, without the companion KaTeX HTML formula tree. In a Windows / Zotero 10.0.5 test with 413 nonempty annotation comments, rendering and sanitization took 62.6% less time, DOM mounting and synchronous layout took 52.3% less time, and cumulative generated DOM elements fell by 63.1%. A separate retained-preview probe with the 12 longest comments reduced additional allocated memory from 106.9 MiB to 37.8 MiB. These are controlled preview measurements; they do not establish a reduction in total Zotero RAM or a meaningful improvement in Reader startup time.

To try it, open **Settings → Annotation Markdown → Math rendering → Native MathML only (Experimental)**. Formula spacing, height, and typography can differ. **KaTeX HTML + MathML (default)** remains the default and is available to switch back at any time.

See the [MathML-only benchmark, native interaction tests, and visual comparison](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.12.0/docs/performance-investigations/2026-10-08-mathml-only.md) for the sample, methodology, results, and limitations.

### Changed

- Clarify the math-output choices and use consistent **font size** labels for Markdown previews and the floating outline.

### Fixed

- Preserve formula scroll positions when identical preview output is refreshed after focus or DOM attribute changes, including wide formulas in page annotation popups.
- Avoid packaging standalone KaTeX WOFF2 fonts that are already embedded in the stylesheet; retain WOFF and TTF fallbacks.

### 新增

- 在设置的 **Math rendering** 中添加默认关闭的原生 MathML 实验选项。切换后即时刷新已打开的 Reader，并保留公式源码；原生公式间距和字体外观可能有所不同。

### 为什么尝试原生 MathML 直出？

公式多、标注长时，由 Zotero 直接排版 MathML，可以省去配套的 KaTeX HTML 公式节点，减少渲染工作和生成的内容。在 Windows / Zotero 10.0.5 上对 413 条非空标注评论的测试中，渲染与清理耗时减少 62.6%，DOM 挂载与同步布局耗时减少 52.3%，累计生成的 DOM 元素减少 63.1%。另一个保留最长 12 条标注预览的测试中，额外分配的内存从 106.9 MiB 降至 37.8 MiB。这些是受控的预览测试结果，不代表整个 Zotero 的内存会按相同比例下降，也尚未证明 Reader 打开速度有明显提升。

在 **设置 → Annotation Markdown → Math rendering → Native MathML only (Experimental)** 中开启。公式间距、高度和字体外观可能有所不同，因此继续标为实验选项；默认仍是 **KaTeX HTML + MathML (default)**，可以随时切回。

完整样本、方法、结果和适用范围见 [MathML 直出性能测试、原生交互验证与排版对照](https://github.com/qrkks/zotero-annotation-markdown/blob/v0.12.0/docs/performance-investigations/2026-10-08-mathml-only.md)。

### 变更

- 明确公式渲染方式的名称，并统一 Markdown 预览与浮动大纲的 **font size** 文案。

### 修复

- 在焦点或 DOM 属性变化后刷新相同预览内容时保留公式滚动位置，包括页内标注弹窗中的宽公式。
- 避免重复打包已嵌入样式表的 KaTeX WOFF2 字体，同时保留 WOFF 和 TTF 回退字体。

## 0.11.1 - 2026-10-07

### Fixed

- Update DOMPurify to 3.4.16 and KaTeX to 0.18.2 to address upstream security advisories.

### Changed

- Add real-Zotero screenshots to both READMEs and clarify the markdown-it origins of highlight syntax.

### 修复

- 更新 DOMPurify 至 3.4.16、KaTeX 至 0.18.2，修复上游安全公告涉及的问题。

### 变更

- 为中英文 README 添加真实 Zotero 截图，并说明高亮语法在 markdown-it 生态中的来源。

## 0.11.0 - 2026-09-30

### Added

- Add optional acceleration when clearing tag filters restores many annotations. The experimental option is off by default and currently supports Zotero 10.0.3. It uses cached row heights and restores distant native rows in small batches; it does not accelerate the first opening.

### Changed

- Remove the experimental label from page annotation popup Markdown rendering. Keep its independent switch and off-by-default behavior.
- Clarify when experimental tag-filter restoration acceleration applies, including when to enable it, its supported Zotero version, and the first-opening limitation.

### Fixed

- Keep popup and sidebar Markdown previews synchronized after editing the same annotation, and stabilize formula scrolling in popups.
- Reduce add-on overhead when opening large annotation lists, including when Markdown rendering is disabled.
- Support Markdown emphasis boundaries next to CJK text.
- Update markdown-it to 14.3.1 to fix excessive processing time for certain automatically linked text.

### 新增

- 新增可选的标签筛选恢复加速功能，减少取消筛选时大量标注恢复造成的卡顿。该实验性选项默认关闭，目前支持 Zotero 10.0.3，使用缓存行高并分批恢复远处原生标注行，不加速首次打开。

### 变更

- 移除页内标注弹窗 Markdown 渲染的实验性标签，保留独立开关和默认关闭行为。
- 补充实验性标签筛选恢复加速的使用条件，说明开启时机、支持的 Zotero 版本和首次打开限制。

### 修复

- 编辑同一条标注后，同步弹窗与侧栏的 Markdown 预览，并稳定弹窗中的公式滚动。
- 减少大型标注列表打开时的插件开销，包括 Markdown 渲染关闭时的额外开销。
- 支持紧邻中日韩文字的 Markdown 强调语法边界。
- 更新 markdown-it 至 14.3.1，修复部分自动链接文本处理耗时过长的问题。

## 0.10.2 - 2026-09-28

### Fixed

- Open the fast editor automatically for newly focused empty page annotation popups after Zotero's layout settles, without requiring a second click.
- Keep popup fast editing independent from experimental popup Markdown rendering, preserve the native fallback, and cancel automatic takeover when focus moves elsewhere.

### 修复

- 新建空页内标注弹窗获得焦点后，等待 Zotero 布局稳定并自动打开快速编辑器，无需再次点击。
- 将弹窗快速编辑与实验性弹窗 Markdown 渲染解耦，保留原生回退，并在焦点移到别处时取消自动接管。

## 0.10.1 - 2026-09-27

### Fixed

- Keep page annotation popups open when Escape exits the fast editor, returning to the Markdown preview on the first press.
- Stabilize popup outline clicks and hover tooltips while Zotero continues updating popup DOM and position.
- Make first-time editing of empty popup comments predictable, retain scrolling after large pastes, restore the native Add Comment entry when left empty, and keep newly rendered long previews inside the Reader viewport.

### 修复

- 在快速编辑器中首次按下 Escape 时仅退出编辑并返回 Markdown 预览，不再同时关闭页内标注弹窗。
- Zotero 持续更新弹窗 DOM 和位置时，保持弹出大纲的点击与悬停提示稳定可用。
- 统一空弹出评论的首次编辑行为；大量粘贴后保持可滚动，内容仍为空时恢复原生“添加评论”入口，并将新生成的长预览限制在 Reader 可视区域内。

## 0.10.0 - 2026-09-25

### Added

- Extend the floating outline to long rendered page annotation popups with at least two headings. The popup outline stays outside Zotero's annotation DOM, follows the remembered open/closed preference, and remains hidden while editing.

### Improved

- Reveal popup Markdown and its outline together only after layout settles, keep them visible through repeated Zotero position and child-list updates, and cap the initial hidden wait when Zotero's final position is delayed.
- Keep the compact popup outline label on one line and constrain the expanded panel to the available viewport height.

### 新增

- 浮动大纲现已支持包含至少两个标题的长页内标注弹窗。弹窗大纲位于 Zotero 标注 DOM 之外，沿用已记住的展开/收起偏好，并在编辑时保持隐藏。

### 改进

- 仅在布局稳定后同时显示弹窗 Markdown 与大纲；Zotero 后续反复更新位置或子节点时保持可见，并在最终定位延迟时限制首次隐藏等待时间。
- 弹窗大纲的小标签保持单行，展开面板高度限制在当前视口可用空间内。

## 0.9.0 - 2026-09-23

### Added

- Add safe optional color suffixes for highlighted Markdown, such as `==Risk=={.red}`, with yellow, red, orange, green, blue, purple, and gray presets.
- Add an off-by-default **Render page annotation popups as Markdown (Experimental)** setting. When enabled, popup comments use Markdown previews and the fast editor when Zotero exposes the required update capability; disabling it returns popup sizing, positioning, display, and editing fully to Zotero.

### Improved

- Show formulas in floating outline entries by cloning the already-rendered visible KaTeX DOM from their headings, without parsing the formulas again. Hover tooltips preserve the source TeX so complex formula structure remains unambiguous.
- Render Markdown comments reliably in page annotation popups, including when Zotero reuses popup DOM or replaces native popup content without changing the annotation ID. Native intermediate content and provisional positions stay hidden while Markdown renders; after Zotero's deferred measurement, the popup appears at its final native position without visible flicker or jumping. Popups use a stable wider viewport-aware width, and padded long previews scroll within a bounded area without entering editing.

### 新增

- 高亮 Markdown 新增安全的可选颜色后缀，例如 `==风险=={.red}`；支持黄色、红色、橙色、绿色、蓝色、紫色和灰色预设。
- 新增默认关闭的 **Render page annotation popups as Markdown (Experimental)** 设置。开启后，页内标注弹窗使用 Markdown 预览，并在 Zotero 提供所需更新能力时使用快速编辑器；关闭后，弹窗尺寸、定位、显示和编辑完全交还 Zotero。

### 改进

- 浮动大纲条目直接克隆标题中已经渲染的可见 KaTeX DOM 来显示公式，不再将公式降为纯文本，也不重复解析公式；鼠标悬停提示保留源 TeX，使复杂公式的结构保持明确。
- 页内标注弹窗稳定支持 Markdown 评论渲染，包括 Zotero 复用弹窗 DOM 或在注释 ID 不变时替换原生弹窗内容的情况。Markdown 渲染期间会屏蔽原生中间内容和临时位置；Zotero 延迟测量完成后，弹窗直接显示在最终原生位置，不再出现可见闪烁或跳动。弹窗使用更宽且受视口约束的稳定宽度，带内边距的长预览可纵向滚动且操作滚动条不会进入编辑。

## 0.8.1 - 2026-09-21

### Added

- Add a separate 80%–200% text size setting for the floating outline. Keep 100% at the previous size and widen the outline panel when enlarged, within the available reader space.
- Extend the Markdown preview font size choices from 150% up to 200%.
- Move the Markdown preview font size control into **Reader Annotations** beside its rendering options.
- Accept `t:` and `t：` as case-insensitive, line-leading shortcuts for automatic `todo` tagging and cleanup.

### 新增

- 浮动大纲新增独立的 80%–200% 文字大小设置；100% 保持原有大小，放大时在阅读器可用空间内相应加宽面板。
- Markdown 预览字号上限由 150% 提高到 200%。
- 将 Markdown 预览字号设置移入 **Reader Annotations** 分组，紧邻渲染选项。
- 自动 `todo` 标签及清理规则新增行首简写 `t:` 和 `t：`，不区分大小写。

### Fixed

- Keep math in floating outline titles concise by omitting KaTeX's duplicate accessibility and source text.

### 修复

- 浮动大纲的公式标题不再重复拼接 KaTeX 的辅助阅读文字与公式源码。

## 0.8.0 - 2026-09-19

### Added

- Optionally add a lowercase `todo` annotation tag when a saved comment contains a line-leading `todo:` or `todo：` directive in any letter case. The option is off by default.
- Add a separate, off-by-default cleanup option that removes the lowercase `todo` tag after a saved comment no longer contains a todo directive.
- Place the todo tag options in their own **Annotation Tags** settings group.

### 新增

- 可选功能：标注评论保存后若含行首 `todo:` 或 `todo：` 指令（不区分大小写），自动给标注添加小写 `todo` 标签；默认关闭。
- 新增独立的自动清理选项：评论保存后不再含待办指令时，移除该标注的小写 `todo` 标签；默认关闭。
- 将待办标签选项放入独立的 **Annotation Tags** 设置分组。

## 0.7.1 - 2026-09-17

### Fixed

- Preserve prose immediately following `$$...$$` display math, including multiline formulas and formulas in list items.
- Hide the floating outline when the annotation sidebar tab is not visible, including when a page annotation popup selects the corresponding hidden sidebar row.

### 修复

- 保留紧跟在 `$$...$$` 显示公式后的正文，包括多行公式和列表项中的公式。
- 当前侧栏不在“注释”标签页时隐藏浮动大纲，避免页内标注弹窗选中隐藏的侧栏标注后在左上角误显示大纲。

## 0.7.0 - 2026-09-10

### Added and improved

#### Floating outline

- Show a compact floating outline for the selected annotation when its rendered Markdown contains at least two headings. The outline stays fixed to the annotation-sidebar viewport, prefers the unobtrusive space to its right, falls back to the left when needed, follows heading hierarchy, highlights the current section, and scrolls only the annotation sidebar when a heading is chosen. It is enabled by default and can be disabled in the add-on settings.
- Remember the user's explicit outline open/closed choice across annotations, Readers, and Zotero restarts. Editing and annotations without an outline hide it temporarily without changing that preference.

#### Long annotation navigation

- Position selected annotations taller than the sidebar viewport near the top with a 2px inset, consistently when navigating forward or backward from the sidebar or document page.
- Use Zotero's native smooth selection scroll as the only scrolling action by adjusting the target's CSS scroll margins; short annotations retain native positioning.
- Preserve the visible sidebar position when leaving the fast editor with Escape. After the preview is restored, bring a completely offscreen annotation back with one smooth scroll to the same 2px inset.
- Cancel pending Escape recovery on new user input, another selection, editor re-entry, refresh, or shutdown. Ordinary blur does not pull the previous annotation back into view.

### 新增与改进

#### 浮动大纲

- 当前选中标注的 Markdown 预览包含至少两个标题时，显示紧凑的浮动大纲；大纲固定在标注侧栏视口，优先利用右侧空白、空间不足时回退到左侧，同时保留标题层级、高亮当前章节，点击标题时只滚动标注侧栏。该功能默认开启，也可在插件设置中关闭。
- 在不同标注、Reader 和 Zotero 重启后记住用户主动选择的大纲展开/收起状态；编辑或当前标注没有大纲时仅暂时隐藏，不改变该偏好。

#### 长标注导航

- 从侧栏或文档页面前后切换标注时，高于侧栏视口的单条选中标注会稳定定位到顶部，保留 2px 间距。
- 通过 CSS 滚动边距调整定位范围，由 Zotero 原生平滑滚动一次完成选择定位；短标注沿用原生定位。
- 按 Esc 退出快速编辑时保持可见的侧栏位置；预览恢复后，只有整条标注完全不可见时，才平滑滚动一次到相同的顶部 2px 位置。
- 新的用户操作、切换选中标注、重新编辑、刷新或关闭会取消待执行的 Esc 定位补救。普通失焦不会把上一条标注拉回视窗。

## 0.6.3 - 2026-09-02

### Changed

- Simplify the fast editor setting label and description to focus on reducing typing lag in documents with many annotations.

### Fixed

- Restore the fast editor's native right-click menu and keep cut, copy, and paste available without closing the editor.
- Keep the fast editor open while dragging the annotation sidebar scrollbar.
- Preserve the selected annotation and its expanded preview during sidebar scrolling.
- Keep caret placement working when clicking back into the fast editor after scrolling, without forced refocusing or sidebar jumps.
- Allow wide display equations to scroll horizontally without opening the comment editor or collapsing the preview.

### 调整

- 精简快速编辑器的设置名称和说明，突出减少批注较多的文档中的输入卡顿。

### 修复

- 恢复快速编辑器的原生右键菜单，使用剪切、复制和粘贴时保持编辑器打开。
- 拖动批注侧栏滚动条时保持快速编辑器打开。
- 侧栏滚动时保留批注选中状态及展开的预览。
- 滚动后点击快速编辑器可正常定位光标，避免强制重新聚焦和侧栏跳动。
- 支持超宽块级公式横向滚动，避免滚动时误入评论编辑或收起预览。

## 0.6.2 - 2026-08-26

### Fixed

- Preserve Weavero link colors in this plugin's rendered annotation previews, respect Weavero's `recolorAmLinks` setting, and retain Zotero's native link color as a fallback.

## 0.6.1 - 2026-08-23

### Fixed

- Keep newly saved fast-editor comments synchronized when Zotero refreshes the annotation DOM, so reopening an annotation immediately shows its source.
- Preserve the annotation's sidebar position after large pastes and reduce paste-related visual jumps.
- Restore native Ctrl/Cmd+A, Ctrl/Cmd+Z, and arrow-key behavior in fast comment editors, including annotations selected directly from the document page.
- Prevent rendered links from also opening the fast editor, including on repeated clicks.
- Preserve Weavero handling for supported `zotero://select`, `zotero://open`, `zotero://open-pdf`, and `zotero://note` links in rendered comments.

## 0.6.0 - 2026-08-20

### Added

- Add a fast annotation comment editor that bypasses Zotero's increasingly slow native editor in books with many sidebar tags.
- Enable the fast editor by default while retaining a preference that restores Zotero's native editor.
- Fall back automatically to Zotero's native editor when the Reader annotation update capability is unavailable.

### Changed

- Save fast-editor changes on blur or Escape, matching Zotero's native editing workflow without separate Save or Cancel controls.
- Grow the editor with its content and preserve the sidebar position of annotations that are already visible.
- Retain declared Zotero 9.0 compatibility while validating this release primarily on the latest Zotero 10 release.

### Fixed

- Preserve Backspace, Delete, and arrow-key behavior inside fast comment editors.
- Save and immediately render comments that were empty before editing.
- Avoid briefly showing Zotero's native editor before the fast editor takes over.
- Reduce sidebar scroll jumps when editing partially visible annotations in large books.

### Further reading

- User-facing rationale: [why the replacement editor can be faster](docs/en/user-guide.md#why-the-replacement-editor-can-be-faster).
- Developer details: [fast editor flow](docs/en/architecture.md#fast-editor-flow), [performance rationale and limits](docs/en/architecture.md#performance-rationale-and-limits), and the [implementation map](docs/en/architecture.md#fast-editor-implementation-map).
- Chinese documentation: [使用指南](docs/zh-CN/user-guide.md#为什么替代编辑器可以更快) and [架构与实现索引](docs/zh-CN/architecture.md#快速编辑器实现索引).

## 0.5.4 - 2026-08-19

### Fixed

- Upgrade DOMPurify to 3.4.13 to address GHSA-55q2-fjhq-7xh7.

## 0.5.3 - 2026-08-19

### Changed

- Declare compatibility with Zotero 10.0 while retaining Zotero 9.0 support.
- Migrate the source and verification workflow to TypeScript and pnpm without changing the add-on's intended behavior.

## 0.5.2 - 2026-07-20

### Fixed

- Continue cleaning active readers when a previously closed reader exposes an inaccessible DOM wrapper during plugin shutdown.
- Aggregate repeated best-effort shutdown cleanup failures instead of emitting one warning per failed cleanup step.
- Rotate the diagnostic log at 5 MiB and retain one backup so diagnostic storage remains bounded.

## 0.5.1 - 2026-07-20

### Fixed

- Remove rendered previews and restore Zotero's native annotation comments immediately when the plugin is disabled.
- Clean stale preview nodes left by older or interrupted plugin instances.

## 0.5.0 - 2026-07-19

### Added

- Automatically turn bare URLs in rendered annotation comments into clickable links.

### Fixed

- Open rendered links through Zotero on the first click without entering annotation editing.
- Keep links rendered when Zotero marks an outer annotation container as selected.

## 0.4.1 - 2026-07-19

### Changed

- Keep surrounding rendered annotation previews mounted while editing so leaving an editor no longer causes sidebar-wide DOM replacement and repainting.

### Fixed

- Preserve Zotero's native add-comment control for annotations whose comments are empty.

## 0.4.0 - 2026-07-16

### Added

- Added automatic, render-all, and viewport-near annotation rendering strategies in the preferences pane.
- Added bounded HTML and offscreen rendered-DOM caches with least-recently-used eviction.
- Added performance diagnostics for lazy rendering, cache usage, and editing lifecycle behavior.

### Changed

- Render up to four inexpensive annotations per idle period while keeping expensive annotations isolated to a single idle turn.
- Prioritize the currently selected annotation and pre-render small annotation sets automatically.
- Preserve rendered previews outside the viewport within a bounded budget and let the browser skip offscreen layout and paint work.
- Temporarily detach other rendered previews while an annotation editor has focus, then restore the same DOM nodes after editing.

### Fixed

- Render the sidebar annotation selected from a PDF page before its dormant editor receives focus.
- Avoid repeated Markdown and KaTeX work when scrolling away from and back to previously rendered annotations.

## 0.3.3 - 2026-06-15

### Changed

- Reduced Reader sidebar work for large annotation sets by lazily rendering annotation Markdown previews near the viewport.
- Paused annotation Markdown rendering while editing and resumed only the edited annotation after focus leaves.

### Fixed

- Avoided observing character data changes inside active annotation editors.
- Avoided treating Zotero native note editor DOM as reader annotation comments.
- Reduced repeated full-sidebar scans from annotation mutation events.

## 0.3.2 - 2026-06-10

### Changed

- Clarified the annotation paste preference label to distinguish annotation comments from other paste targets.

### Fixed

- Fixed copied LaTeX `\[...\]` display formulas failing to render when pasted without surrounding blank lines.
- Fixed double-escaped copied `\\[...\\]` display formula delimiters in the same adjacent-to-text case.

## 0.3.1 - 2026-06-08

### Fixed

- Reduced PDF scrolling stutter when LaTeX math rendering is enabled by ignoring unrelated Reader mutations.
- Avoided rerendering unchanged annotation comments during repeated Reader scans.

## 0.3.0 - 2026-06-08

### Added

- Added LaTeX math rendering for annotation Markdown previews.
- Added support for `$...$`, `$$...$$`, `\(...\)`, and `\[...\]` math delimiters.
- Added a preference to enable or disable LaTeX math rendering.

### Changed

- Embedded KaTeX woff2 fonts in the generated preview CSS so math symbols render reliably in Zotero Reader.

## 0.2.0 - 2026-05-19

### Added

- Added a Zotero preferences pane for Markdown rendering options.
- Added preview font size control from 80% to 150%.
- Added plugin icon support in preferences, plugin manager, and README.
- Added basic styles for inline code and fenced code blocks.
- Added plain-text paste handling for annotation comments to preserve Markdown line breaks.

## 0.1.7 - 2026-05-18

### Added

- Initial release for Zotero 9.0.x.
- Render Zotero reader sidebar annotation comments as Markdown.
- Preserve original Markdown source text while editing.
- Preserve single line breaks as visible line breaks.
- Sanitize rendered output instead of trusting raw HTML.
