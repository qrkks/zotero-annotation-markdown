# Reader 标注渲染性能验证 · 2026-12-09

[English summary](#english-summary) | [简体中文](#简体中文) | [结构化测试数据](2026-12-09-reader-rendering-performance.json)

## English summary

Tests ran on Windows with Zotero 10.0.10, Gecko 140, and Annotation Markdown 0.16.4 built from `a08e56d`. An isolated profile used synthetic PDFs and a byte-identical copy of the real 423-annotation PDF with its cached crops.

- **Rendering cost.** In the synthetic mixed fixture, HTML generation and sanitization averaged 9.04 ms per render, with 1.02 ms for the preview DOM write. The real PDF averaged 106.08 ms and 4.87 ms over 38 observed render operations. A separate 32-comment run attributed 687 ms of the 969 ms default-mode rendering time to DOMPurify.
- **Native MathML.** The existing main-thread KaTeX MathML option reduced the real Reader’s downward scroll frame-gap P95 from 283 to 167 ms. The median first preview was 6.64 versus 6.51 seconds. The 32-comment renderer test showed 969 versus 490 ms and kept all 966 formulas in the output.
- **Worker and Rust.** Moving generation to a JavaScript Worker reduced main-thread compute from 2.11 to 1.77 seconds for the default output, with batch elapsed time increasing from 2.21 to 2.44 seconds. With both engines producing MathML in a Worker, `math-core` reduced elapsed time from 1.41 to 0.97 seconds and Zotero process-tree CPU time from 1.80 to 1.04 seconds. Resident-memory samples did not establish a saving. Across all 13,344 formulas in the real PDF, 21 used the KaTeX fallback.
- **Integrated prototype.** In four visible Reader pairs with both arms producing native MathML, the `math-core` Worker improved downward scroll P95 from 242 to 167 ms. First preview increased from 6.63 to 8.34 seconds, and return-scroll P95 increased from 133 to 183 ms. Eight synthetic formulas displayed after the matrix-spacing adjustment, and both deliberately unsupported inputs used the fallback. The existing MathML option is the current choice for dense sidebars. The Worker build remains a local experiment.

[Structured results](2026-12-09-reader-rendering-performance.json) · [KaTeX formula capture](../images/reader-math-core-qa-control-2026-12-09.png) · [Worker formula capture](../images/reader-math-core-qa-worker-2026-12-09.png)

## 简体中文

### 测试环境和口径

- Windows、Zotero 10.0.10、Gecko 140，基准插件为 0.16.4，源码提交为 `a08e56d`。最终接入 Worker 的本地实验包版本为 0.16.4.2。测试在独立 Zotero 配置中进行，结束后按文件哈希确认已恢复原测试包。
- 合成夹具有 40 条普通 Markdown、40 条公式、40 条 SVG、40 条 Mermaid，以及一份 320 条混合标注的 PDF。混合组约四分之一含公式。真实 PDF 为 84,099,141 字节，副本与原文件逐字节一致。副本保留了 423 条标注和 395 张已有截图缓存，413 条标注有评论。
- Reader 测试使用已预热的 PDF，每次重新打开 Reader。渲染策略为 `auto`，关闭大纲和弹窗预览，按样本开启 SVG 或 Mermaid。首帧以 DOM 出现后的第二个 `requestAnimationFrame` 为标记。滚动测试每个方向进行 12 次分段跳转，帧计时关闭性能日志。各组的预热轮次单独处理。
- 计时范围为侧栏。独立渲染器或 Worker 测试的结果限于内容生成、清理及传输。Reader 正文首帧、连续滚轮输入和编辑输入延迟在本轮范围之外。诊断日志中的部分正文样本含非 UTF-8 字节，汇总时按字节读取并仅解析数值字段。早期接入实验的窗口曾处于隐藏状态，相关帧计时已剔除。

### 合成样本的渲染开销

每种内容各跑三轮诊断。均值按 `perf lazyRender` 实际渲染次数计算，P95 为各轮单条渲染 P95 的中位数。

| 内容 | 实际渲染次数 | 内容转换与清理均值 | 写入 DOM 均值 | 单条渲染 P95 |
| --- | ---: | ---: | ---: | ---: |
| 普通 Markdown | 117 | 2.95 ms | 1.08 ms | 11 ms |
| LaTeX 公式 | 111 | 21.18 ms | 1.41 ms | 40 ms |
| 混合标注 | 163 | 9.04 ms | 1.02 ms | 32 ms |
| SVG | 108 | 19.89 ms | 2.06 ms | 42 ms |
| Mermaid | 108 | 13.40 ms | 1.22 ms | 28 ms |

混合组的内容转换与清理占转换和 DOM 写入两项计时的约 **90%**。同一渲染器在 Zotero Gecko 窗口中对每种内容各取 80 个分段样本，公式组的 HTML 清理和 KaTeX 生成均值分别为 **4.89 ms** 和 **1.57 ms**。SVG 组的 SVG 处理约 **5.50 ms**，Mermaid 组从图表源到安全 SVG 的处理约 **4.30 ms**，其中 SVG 阶段约 **2.40 ms**。

### 合成 PDF 与真实 PDF 的侧栏对照

每种 PDF 各跑三轮开启和三轮关闭 Markdown 预览的对照。下表为中位数。关闭预览的对照仍加载插件，关闭的是侧栏 Markdown 渲染。

| 指标 | 合成 PDF，320 条 | 真实 PDF，423 条 |
| --- | ---: | ---: |
| 关闭时的原生侧栏首帧 | 1.51 s | 4.13 s |
| 启用时的原生侧栏首帧 | 1.60 s | 3.95 s |
| 启用时的首个 Markdown 预览帧 | 2.08 s | 6.22 s |
| 启用时原生侧栏首帧到首个预览的间隔 | 0.31 s | 2.12 s |
| 向下跳转的帧间隔 P95，关闭 → 启用 | 17 → 50 ms | 200 → 279 ms |
| 向上跳转的帧间隔 P95，关闭 → 启用 | 17 → 33 ms | 17 → 267 ms |

真实 PDF 的三轮诊断共采到 38 次渲染。内容转换与清理平均 **106.08 ms**，约占这两项计时总和的 **96%**。DOM 写入平均 **4.87 ms**。单条渲染 P95 的中位数为 **310 ms**，同步侧栏扫描与调度分别为 188、194 和 118 ms。同一会话额外复跑一次合成 PDF，原生侧栏和首个 Markdown 预览分别为 1.87 和 2.23 秒。侧栏帧时间存在轮次波动。

### 真实评论的分段计时与 MathML 输出

按评论源码长度分位抽取 32 条真实评论。每种输出跑三轮，表中为各轮整批计时的中位数。该段在 Zotero Gecko 窗口测渲染器本身，另外用一个小 Wasm 模块验证了该环境的执行能力。

| 指标 | KaTeX HTML + MathML | KaTeX 仅原生 MathML |
| --- | ---: | ---: |
| 渲染器整批耗时 | 969 ms | 490 ms |
| KaTeX 公式生成 | 204 ms | 88 ms |
| DOMPurify 清理 | 687 ms | 353 ms |
| 输出字符数 | 1,650,789 | 456,094 |
| MathML 公式数 | 966 | 966 |

默认输出中的 DOMPurify 清理约占渲染耗时的 **71%**。仅原生 MathML 将样本的输出字符数减少约 **72%**。

同一份真实 PDF 上，两种输出均由现有插件在主线程生成，分别跑三轮 Reader 对照。

| Reader 指标 | HTML + MathML | 仅原生 MathML |
| --- | ---: | ---: |
| 首个 Markdown 预览 | 6.64 s | 6.51 s |
| 向下滚动的帧间隔 P95 | 283 ms | 167 ms |
| 向上滚动的帧间隔 P95 | 217 ms | 167 ms |

向下滚动三轮均有改善，中位数下降约 **41%**。首个预览的差异小于轮次波动。

### JavaScript Worker 原型

在 Reader 的 Worker 中运行同一渲染器的 Markdown 和公式字符串生成，主线程执行原有 DOMPurify 清理。32 条真实评论每批四条，各条件三轮。清理结果逐条与现有渲染器的输出一致。

| 输出 | 主线程计算时间，现有路径 → Worker | 整批耗时，现有路径 → Worker |
| --- | ---: | ---: |
| HTML + MathML | 2.11 → 1.77 s | 2.21 → 2.44 s |
| 仅原生 MathML | 0.79 → 0.71 s | 1.02 → 0.94 s |

该次 Worker 冷启动约 205 ms。默认输出下，Worker 减少了主线程计算，但整批耗时增加。按这轮原型估算，其他开销相同时，把生成从约 344 ms 降到约 115 ms 才能追平主线程批处理。这个估算适用于该批次和分批方式。

### Rust/Wasm Worker 的引擎对照

使用同一批 32 条真实评论、966 个公式，在实际 Reader 的 Worker 中对比 JavaScript KaTeX、`katex-rs` 0.1.1 和 `math-core` 0.9.0。每种条件三轮，按四条分批，保留主线程的 DOMPurify 清理。CPU 时间由 Gecko 进程树累计计时得到。

| 输出与引擎 | Worker 生成 | 整批耗时 | Zotero CPU 时间 | 回退公式数 |
| --- | ---: | ---: | ---: | ---: |
| HTML + MathML · JavaScript KaTeX | 377 ms | 2.99 s | 3.26 CPU s | 0 |
| HTML + MathML · `katex-rs` | 322 ms | 2.85 s | 2.94 CPU s | 0 |
| 仅 MathML · JavaScript KaTeX | 190 ms | 1.41 s | 1.80 CPU s | 0 |
| 仅 MathML · `katex-rs` | 181 ms | 1.11 s | 1.22 CPU s | 0 |
| 仅 MathML · `math-core` | 87 ms | 0.97 s | 1.04 CPU s | 1 |

`math-core` 相比同样输出 MathML 的 JavaScript Worker，三轮批处理均更快，耗时中位数降低约 **31%**。进程私有驻留内存采样存在波动，无法由这组数据确认净节省。`math-core` 的 Wasm 线性内存容量约为 1.19 MiB。

对整份真实 PDF 的 413 条评论运行单独的转换覆盖率检查。共处理 **13,344 个公式**，其中 **21 个公式**回退到 KaTeX，涉及 **15 条评论**。输出保留 13,344 个 MathML 公式，记录的错误元素为 0。引擎产出的标记结构存在差异，显示验证另见下面的原生 Reader 测试。

### 接入真实 Reader 的 `math-core` 实验

真实 PDF 跑了四组配对。对照使用现有主线程 KaTeX MathML。实验将生成发给 `math-core` Worker，最多四个待处理请求，生成结果回到主线程清理与挂载，失败公式切回 KaTeX。

| 指标 | 现有主线程 KaTeX MathML | `math-core` Worker |
| --- | ---: | ---: |
| 原生侧栏首帧 | 3.66 s | 5.02 s |
| 打开到首个 Markdown 预览 | 6.63 s | 8.34 s |
| 原生侧栏首帧到首个预览的间隔 | 3.53 s | 2.50 s |
| 向下分段滚动的帧间隔 P95 | 242 ms | 167 ms |
| 向上分段滚动的帧间隔 P95 | 133 ms | 183 ms |

首个预览在四组接入对照中均更晚。向下滚动的帧间隔 P95 在三组中改善，向上滚动两组改善。向下到达末尾后的采样中，视窗内均有五条带评论的标注，Worker 四轮均为 0 条已完成预览，对照为 0–1 条。原生侧栏首帧也存在波动，报告同时保留了每轮的完整打开时间和分段时间。

合成公式夹具检查了分式、矩阵、对齐公式、宏、积分、上下标和两条回退公式。修正 Worker 输出的矩阵列间距后，八条均显示，其中两条按设计回退到 KaTeX。截图仍可见矩阵和对齐公式的行高差异。上下标用例的双竖线在两种输出中使用不同的 Unicode 字符，其余七条的规范化文本一致。

[KaTeX 公式截图](../images/reader-math-core-qa-control-2026-12-09.png) · [Worker 公式截图](../images/reader-math-core-qa-worker-2026-12-09.png)

### 当前决定

公式密集文档优先使用现有的主线程 KaTeX **仅原生 MathML** 选项。保留 `math-core` Worker 的实验结果和回退证据。发布判断以真实 Reader 的首个预览、双向滚动和视窗内预览完成度为依据。

[全部结构化证据](2026-12-09-reader-rendering-performance.json) · [性能诊断字段](../zh-CN/performance-diagnostics.md) · [早期 MathML 实验](../performance-investigations/2026-10-08-mathml-only.md)
