# 开发与发布

[English](../en/development.md)

## 本地开发

```powershell
pnpm install
pnpm test
pnpm run typecheck
pnpm run build
pnpm run package
```

打包会生成可安装的 XPI：

```text
dist/zotero-annotation-markdown.xpi
```

通过 Zotero 插件管理器安装 XPI，在真实阅读器中进行验证。XPI 包含运行文件与许可声明。发布时只上传 XPI；GitHub 自动为发布标签提供 **Source code (zip)** 和 **Source code (tar.gz)**，供开发者下载，安装插件时不需要这些文件。XPI 内的 `SOURCE.txt` 提供两种格式的链接、规范化项目构建输入的校验值及重建步骤。解压源码快照后运行 `pnpm install --frozen-lockfile`，再运行 `pnpm run package`；锁文件固定依赖版本，第三方声明列出对应包及上游源码地址。

`pnpm-workspace.yaml` 在所有平台上将 `virtualStoreDirMaxLength` 固定为 60。否则，pnpm 的 Windows 与 Linux 默认值会生成不同的依赖目录名，esbuild 将这些路径写入构建文件后会改变 XPI 哈希。比较本地与 CI 发布产物时应保留此设置。手动运行 Release 工作流会输出各打包文件的哈希，便于定位差异。

## 验证

用于宣传导入的 GitHub Pages 官网位于 `site/`，使用独立依赖和部署工作流。本地预览、浏览器检查与回滚方法见[官网开发说明](../../site/README.md)。

Fluent 资源布局、新增语言的方法及翻译专项检查，参见[本地化与翻译贡献](localization.md)。

发布前运行完整的本地验证流程：

```powershell
pnpm run verify
```

该命令会运行自动化测试和 TypeScript 检查、构建插件，并打包 XPI。`src/` 下的模块全部使用严格 TypeScript；偏好面板入口独立打包为 `dist/addon/preferences.js`，VM 测试执行实际生成的脚本；`addon/` 中由 Zotero 直接执行的文件仍保留 JavaScript，`scripts/` 下的常用 Node 工具使用 `.mts`。各模块所有权和运行边界参见[架构与文件职责](architecture.md)。核心渲染、设置、DOM 适配、阅读器生命周期和打包流程已有自动化测试覆盖，但 Zotero 阅读器侧栏仍需在真实 Zotero 中检查。

所有测试均使用 TypeScript。Vitest 运行 `tests/**/*.test.ts`；`pnpm run typecheck` 会检查源码，通过 `tsconfig.scripts.json` 执行 `pnpm run typecheck:scripts` 检查 Node 工具，并通过 `tsconfig.test.json` 执行 `pnpm run typecheck:tests` 检查测试。测试及辅助函数遵循与源码相同的严格规则；测试配置仍允许导入独立的 JavaScript 实验原型；常用工具采用只包含 Node 类型的独立严格配置，并限制为可擦除的类型语法、显式类型导入，让 Node.js 24 无需加载器或预先编译即可直接运行 `.mts`。mock 应复用生产接口，异常输入应在明确的测试边界中保留。单独执行 `pnpm test` 不进行类型检查。

[SVG 样例指南](../examples/svg-samples.md)从回归样例生成。修改样例后运行 `node scripts/svg-samples.mts`；文档检查会确认六个公开复制块仍与原始样例一致。运行 `pnpm exec vitest run tests/svg-rendering.test.ts tests/svg-compatibility.test.ts tests/svg-fonts.test.ts` 可复跑 SVG 回归，真实宿主的已保存结果见 [SVG 验证报告](../test-evidence/2026-10-10-svg-mvp.md)。

## 真实 Zotero 发版冒烟

打标签前，应安装最终生成的准确 XPI，并记录其 SHA-256。在最新受支持的 Zotero 版本中，使用标注很多的文档检查：

1. 已有评论在点击其他位置或按 Escape 后都能保存。
2. 原本为空的评论能够保存，并立即恢复为 Markdown 渲染结果。
3. Backspace、Delete 和方向键只编辑文字，不会作用于标注行。
4. 编辑部分可见的标注时，不会意外把它移出侧栏视口。
5. 取消勾选 **Use the fast annotation comment editor** 后恢复 Zotero 原生编辑器；重新勾选后恢复更快的编辑器。
6. 关闭并重新打开 Reader，以及禁用并重新启用插件后，不会留下重复编辑器或旧预览状态。
7. 分别从侧栏和文档页面选择前面、后面的标注，包括起初在视口外的长评论。高于视口的标注应通过一次原生平滑滚动停在顶部附近，保留 2px 间距；同时检查短标注、多选和调整侧栏大小后的情况。
8. 手动把已选中的长标注滚出视野再滚回来：选中和展开状态保持，且没有延迟定位把视口拉回。连续切换选择后，侧栏和工具栏仍正常显示。
9. 在长评论中段或末尾编辑后按 Esc。预览恢复后，标注还有任何部分可见时应保持位置；完全不可见时，才在滚动范围内平滑补救一次到顶部 2px。点击其他位置时不能把旧标注拉回。
10. 在 Esc 定位补救执行前滚动、选择另一条标注、重新编辑或禁用插件，应取消补救并恢复临时滚动样式；保存失败时仍保留编辑器和草稿。
11. 选中包含两个或更多 Markdown 标题的已渲染评论，大纲应作为 Reader 根级固定浮层紧凑出现且不改变标注高度。把选中标注完全滚出视野后，大纲仍固定在侧栏视口；一个标题、多选、标注弹窗和原生笔记均不显示。
12. 关闭弹窗 Markdown 渲染后，连续打开多个页内标注弹窗，确认其尺寸、定位、可见性和预览保持原生。开启快速编辑偏好时，新打开的空弹窗应在宿主布局稳定后直接进入一个文本框，无需再次点击；若立即把焦点移到别处，则必须取消接管。即使 Markdown 弹窗渲染关闭，点击已有弹窗内容也应进入同一个快速文本框。输入不得更新原生编辑器，失焦或按 Esc 必须只保存一次并恢复原生弹窗源码。关闭快速编辑偏好后应回退原生弹窗编辑器。随后开启 **Render page annotation popups as Markdown**，连续打开多个弹窗，包括重复打开同一条标注、视口各边缘附近的标注和一条很长的 Markdown 评论：每个弹窗都应在 Zotero 按最终尺寸完成延迟测量前保持隐藏，随后只在最终原生位置出现一次，不暴露中间内容，不淡入，也不在可见状态下跳动；渲染后的宿主位置通常在下一次稳定绘制时显示，若几何尺寸随后仍有变化则必须回退到稳定检查。宽度应稳定加宽，并在较窄 Reader 窗口中自动收缩；复用的弹窗 DOM（包括同一 ID 下的宿主子节点替换）应渲染当前源码。预览应有清晰的内边距和可用的纵向滚动条，拖动、点击和释放滚动条都必须保持预览状态。在 Reader 保持打开时关闭弹窗 Markdown 渲染，确认就绪标记、预览和尺寸规则均不再残留，并确认快速编辑仍由自己的偏好控制。聚焦编辑器后直接关闭弹窗时，已更改的草稿必须只保存一次，且不能阻止后续弹窗渲染；重新打开时不得出现重复预览或快速文本框。
13. 展开大纲后，在符合条件的标注和 Reader 标签页间切换并重启 Zotero，下一次大纲仍应展开。在 Reader 保持打开时，从插件设置关闭再开启大纲：浮层应消失再恢复，且不能覆盖已记住的展开/收起选择。收起后重复检查；临时编辑或无标题标注同样不能覆盖该选择。
14. 分别用指针和键盘激活多个大纲条目，只应滚动标注侧栏，当前标题高亮随之变化，并且不能打开评论编辑器或清除选中状态。Reader 较宽时应在滚动条外侧向右展开，较窄时应回退到左侧且不能遮住滚动条；同时检查明暗主题。

当前发布线优先在最新版 Zotero 10 中进行真实环境验证。Zotero 9 继续按尽力兼容原则声明支持：缺少快速编辑所需的更新能力时必须由原生编辑器接管，用户也可以手动关闭替代编辑器。

## 发布检查清单

1. 从干净检出或独立工作树开始，然后更新 `package.json`、`addon/manifest.json` 和 `tests/version.test.ts` 中的版本号；依赖发生变化时同步更新 `pnpm-lock.yaml`。
2. 更新 `CHANGELOG.md`，并同步修改受影响文档的中英文版本。
3. 运行 `pnpm run verify` 和 `pnpm audit --prod`。打包会生成 `dist/updates.json`。准备新版本发布时，运行 `Copy-Item dist/updates.json updates.json` 将清单复制到仓库根目录，再运行 `pnpm run release:verify v<version>` 和 `git diff --check`。
4. 使用该检出生成的准确 XPI 完成真实 Zotero 冒烟测试。
5. 提交版本文件、受影响的文档与生成的 `updates.json`。确认 `git diff --exit-code -- updates.json`，然后推送发布提交，并等待常规 CI 工作流通过。
6. 在该提交上创建带注释的 `v<version>` 标签并推送。标签触发的 `Release` 工作流会重新执行全部验证、创建 GitHub Release、只上传 XPI、核对其线上摘要，并检查 GitHub 自动源码 ZIP 是否匹配 XPI 中的项目源码校验值。保留既有发布标签及其源码的可用性。

正常发布流程中不要手工运行 `gh release create`。手工触发 dry-run 时，工作流会检出并验证指定的已有标签，无需发布：

```powershell
gh workflow run release.yml -f tag=v<version>
```

如果标签触发的工作流失败，标签会保留，但不会创建 GitHub Release。不要手工上传资产；应先在 `main` 修复原因，然后在确认不存在 Release 后删除失败且未发布的标签，或改用新的补丁版本。

插件更新清单发布于：

```text
https://raw.githubusercontent.com/qrkks/zotero-annotation-markdown/main/updates.json
```

更完整的插件市场流程应使用仓库的 Zotero 插件发布工作流。
