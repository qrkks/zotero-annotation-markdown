# Zotero Annotation Markdown

<p align="center">
  <img src="addon/icons/annotation-markdown.svg" width="64" height="64" alt="Zotero Annotation Markdown icon">
</p>

<p align="center">
  <a href="https://github.com/qrkks/zotero-annotation-markdown/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/qrkks/zotero-annotation-markdown?display_name=tag&amp;sort=semver"></a>
  <a href="https://github.com/qrkks/zotero-annotation-markdown/releases/latest"><img alt="Latest release downloads" src="https://img.shields.io/github/downloads/qrkks/zotero-annotation-markdown/latest/total?label=latest%20downloads"></a>
  <a href="https://github.com/qrkks/zotero-annotation-markdown/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/qrkks/zotero-annotation-markdown/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="docs/en/user-guide.md#compatibility"><img alt="Zotero 9, 10 and 11" src="https://img.shields.io/badge/Zotero-9%20%7C%2010%20%7C%2011-CC2936?logo=zotero&amp;logoColor=white"></a>
  <a href="LICENSE"><img alt="License: AGPL-3.0-or-later" src="https://img.shields.io/badge/license-AGPL--3.0--or--later-blue"></a>
  <a href="https://zoteroplugins.org/p/zotero-annotation-markdown"><img alt="Zotero Plugins Atlas grade" src="https://zoteroplugins.org/badge/zotero-annotation-markdown.svg"></a>
</p>

English | [简体中文](README.zh-CN.md)

[Website](https://qrkks.github.io/zotero-annotation-markdown/) · [User guide](docs/en/user-guide.md) · [Support](https://qrkks.github.io/zotero-annotation-markdown/support/)

Make Zotero annotation comments easier to read with Markdown headings, lists, color highlights, LaTeX math, and experimental SVG and Mermaid diagrams. Rendering preserves the original source stored by Zotero, so it stays editable.

> This project is actively developed and maintained. If you encounter a bug, rendering or compatibility issue, or have a feature request, feel free to [open an issue](https://github.com/qrkks/zotero-annotation-markdown/issues) and share your feedback. Providing your Zotero and plugin versions, reproduction steps, and minimal examples (Markdown, LaTeX, SVG, or Mermaid when applicable) can help us investigate problems more efficiently.

## Preview

![The same Zotero annotation as editable Markdown source and a rendered preview with headings, color highlights, and LaTeX math](docs/images/source-and-preview-en-b1fdb6f7.webp)

**Left:** edit the Markdown source. **Right:** read the formatted preview. Leave the editor or press **Escape** to save and return to the preview.

| Floating outline | Page annotation popup |
| --- | --- |
| <img src="docs/images/floating-outline-en-c85cb6ee.webp" width="420" alt="A long annotation with nested headings, colored highlights, and its floating outline"> | <img src="docs/images/popup-preview-en-c5e0968e.webp" width="420" alt="An optional page annotation popup displaying formatted Markdown, color highlights, and LaTeX math"> |
| Choose a heading to jump to its section within the annotation sidebar. | Enable **Render page annotation popups as Markdown** in Settings; this option is off by default. |

All screenshots use demonstration text and the English interface in Zotero 10.0.6 with Annotation Markdown v0.16.2. Preview font size is set to 125%.

![Editable Markdown and fenced SVG source on the left, and the same annotation rendered as a singular value decomposition diagram on the right](docs/images/svd-source-and-preview-en-45543380.webp)

**SVG diagrams:** illustrate mathematical ideas such as singular value decomposition directly in annotation comments. Edit the Markdown and fenced SVG source (**left**), then leave the editor or press **Escape** to see the rendered diagram (**right**). The original SVG source stays editable.

SVG rendering is experimental and off by default. Enable **Render SVG diagrams (Experimental)** in Settings to try the [SVD example](docs/examples/svd.md), [six fenced SVG samples](docs/examples/svg-samples.md), or [six raw SVG samples](docs/examples/svg-raw-samples.md).

SVG rendering can produce a complete preview, a compatibility preview with a persistent warning, or source fallback with a reason. Compatibility warnings also appear in the larger-image viewer, and the original source stays unchanged. See the [supported SVG subset](docs/en/user-guide.md#svg-diagrams-experimental).

Since v0.14.2, complete SVGs on their own lines can render without fences or blank separators.

<details>
<summary>See the SVG larger-image viewer</summary>

![The SVD annotation preview on the left and the larger-image viewer with zoom controls, a percentage indicator, and Fit on the right](docs/images/svg-preview-and-viewer-en-80eeea7e.webp)

Click the SVG image to inspect the diagram. Use **− / +** or the mouse wheel to zoom the image and viewer together, **Fit** to restore a complete view, and drag to pan beyond the Reader bounds. Press **Escape** or choose **Close** to return to the annotation.

</details>

![Editable Mermaid source on the left and the same annotation rendered as a study workflow with Yes and No decision branches on the right](docs/images/mermaid-source-and-preview-en-ea40d9d5.webp)

**Mermaid diagrams:** turn a short `mermaid` code block into a study workflow with decision branches. Edit the source (**left**), then leave the editor or press **Escape** to see the generated flowchart (**right**). The original source stays editable.

Mermaid rendering is experimental and off by default. Enable **Render Mermaid diagrams (Experimental)** in Settings to try the [copyable study workflow](docs/examples/mermaid-samples.md). Mermaid uses the same larger-image viewer as SVG.

## Highlights

### Reading previews

- **Markdown and math:** render Markdown and LaTeX formulas in PDF and EPUB annotation sidebars.
- **Highlights:** use `==Highlighted text==` for default yellow, or `==Highlighted text=={.red}` for a preset color. See [supported colors and syntax](docs/en/user-guide.md#highlight-colors).
- **Links:** bare URLs become clickable links.
- **Image links:** preview standalone image URLs, including OpenAI image links without a file extension, while retaining their caption and original link. **Automatically preview image links** is on by default; turn it off in Settings to restore links and stop their automatic preview requests. Explicit Markdown images keep rendering. Click a loaded image to zoom and pan in the larger-image viewer; its caption link opens the original URL. Pasted Google favicon links appear as small source icons beside short site names and stay outside image counts. Failed images fall back to the link.
- **SVG diagrams (Experimental):** preview static SVGs from code blocks or standalone SVG source, with a larger-image viewer. Off by default; see the [supported SVG subset](docs/en/user-guide.md#svg-diagrams-experimental).
- **Mermaid diagrams (Experimental):** preview seven common diagram types from `mermaid` code blocks, preserving source and reusing the larger-image viewer. Off by default; see [Mermaid support and limits](docs/en/user-guide.md#mermaid-diagrams-experimental) and the [copyable workflow example](docs/examples/mermaid-samples.md).
- **Page annotation popups:** optionally render popup comments as Markdown. Off by default.

### Editing and navigation

- **Floating outline:** navigate headings with adjustable outline text size and optional hierarchical numbers. Image sections show `IMG`, `SVG`, `MERMAID`, or their combinations with separate counts on hover; matching page and sidebar labels report annotation totals. Smart numbering skips any sibling group containing an already-numbered heading, along with its descendants.
- **Fast source editing:** edit original Markdown with a [fast comment editor](docs/en/user-guide.md#why-the-replacement-editor-can-be-faster), with a native-editor fallback when unavailable.
- **Todo tags:** manage `todo` tags from `todo:` or `t:` lines in saved comments; `t/paper/method:` adds both `todo` and `todo/paper/method`, with independent automatic adding and cleanup options.
- **Tag-filter acceleration (Experimental):** accelerate clearing tag filters in very large annotation lists when the Reader passes compatibility checks. Off by default, with native fallback otherwise.

### Settings and compatibility

- **Preview controls:** enable sidebar and popup rendering independently, and adjust preview font size and rendering strategy.
- **Math output:** KaTeX HTML + MathML is the default. Optional native MathML can reduce formula rendering cost; spacing and appearance may differ.
- **Settings language:** follow Zotero by default, or switch the settings page immediately to 简体中文 or English without changing Zotero’s language.
- **Safe rendering:** previews are sanitized, stored source stays unchanged, and rendering failures fall back to plain text.
- **Zotero support:** Zotero Desktop 9.0 through 11.0.x. Current validation prioritizes Zotero 11; see [compatibility details](docs/en/user-guide.md#compatibility).

## Installation

Download `zotero-annotation-markdown.xpi` from the [latest release](https://github.com/qrkks/zotero-annotation-markdown/releases/latest). In Zotero, open **Tools → Plugins**, then drag the `.xpi` file into the Plugins window.

If you already have [Add-on Market for Zotero](https://github.com/syt2/zotero-addons) installed, search for **Zotero Annotation Markdown** in the marketplace and install it.

## Documentation

- [User guide](docs/en/user-guide.md)
- [Architecture and file map](docs/en/architecture.md)
- [Development and release](docs/en/development.md)
- [Localization and translation contributions](docs/en/localization.md)
- [Performance diagnostics](docs/en/performance-diagnostics.md)
- [Documentation index and translation policy](docs/README.md)

## Support the project

If this plugin helps with your reading, you can [support its development and maintenance via Alipay or WeChat Pay](https://qrkks.github.io/zotero-annotation-markdown/support/). Contributions are entirely voluntary, with any amount you choose. The plugin is free and open source, with all features available to everyone.

Reporting issues, improving the documentation, and sharing the plugin are also welcome ways to help.

## Quick development

```powershell
pnpm install
pnpm test
pnpm run build
pnpm run package
```

The packaged add-on is generated at `dist/zotero-annotation-markdown.xpi`.

## License

Copyright (c) 2026 qrkks. Licensed under the [GNU Affero General Public License, version 3 or any later version](LICENSE) (`AGPL-3.0-or-later`). See [NOTICE](NOTICE) for the project license notice.

Published releases up to and including v0.15.4 were distributed under MIT. Those existing grants remain valid; the [original MIT notice](licenses/MIT-legacy.txt) is retained for that code. This does not offer the current revision under MIT as an alternative to AGPL.

Third-party components retain their own licenses. Each packaged XPI includes the project license and third-party notices. Install the XPI; GitHub’s automatic **Source code (zip)** and **Source code (tar.gz)** downloads contain the repository at the release tag for developers. `SOURCE.txt` inside the XPI links to that tag and records a checksum of the project build inputs and rebuild instructions. The lockfile pins dependency versions; third-party notices list package and upstream source locations. Contributions to the current project are accepted under `AGPL-3.0-or-later` unless explicitly stated otherwise.
