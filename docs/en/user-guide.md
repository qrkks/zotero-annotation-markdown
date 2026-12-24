# User guide

[简体中文](../zh-CN/user-guide.md)

## Supported behavior

- PDF and EPUB reader sidebar annotation comments render as Markdown by default.
- LaTeX math renders by default with `$...$`, `$$...$$`, `\(...\)`, and `\[...\]` delimiters.
- Single line breaks remain visible.
- Bare URLs become clickable links in rendered previews.
- Text wrapped in `==double equals==` renders with a highlight; an optional color suffix can select a safe preset.
- Editing shows the original Markdown source text in a fast editor that saves on blur or Escape.
- Raw HTML is not trusted; rendered output is sanitized.
- Rendering failures leave the original plain text visible.

### Image links

**Automatically preview image links** in **Reader Annotations** is on by default. Turn it off to restore ordinary links in sidebar and page-popup previews and stop their automatic preview requests. Open Readers update immediately, including their **IMG** labels and outline counts. Explicit Markdown images such as `![description](https://example.org/photo.jpg)` and Google source icons keep their existing behavior. The saved Markdown remains unchanged.

A paragraph consisting only of a Markdown link, reference-style link, or bare URL previews the image when its HTTP(S) path ends in `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.avif`, or `.bmp`. HTTPS links under `images.openai.com/static-rsc/` and versioned paths such as `/static-rsc-4/` are also recognized without a file extension. Sentence links, headings, tight list items, code examples, and other web links keep their normal layout.

Images load lazily and fit the annotation preview width. Click a loaded image, or focus its preview link and press Enter or Space, to open the larger-image viewer shared with SVG and Mermaid. It fits the image to the available space and provides **− / +**, **Fit**, wheel zoom and drag panning. Close it with **Close**, Escape or the backdrop; keyboard focus returns to the preview link. Normal scrolling over the sidebar image still scrolls the annotation. Image viewing works independently of the SVG and Mermaid switches and reuses the loaded preview data.

The original link and its formatted caption remain below the image; choosing the caption opens the original URL through the existing link handler. If the image cannot load, only its caption link remains. This applies to sidebar and page-popup Markdown previews without changing the stored Markdown. Explicit `![description](https://example.org/photo.jpg)` images keep their existing behavior.

Image data is fetched when a preview approaches the viewport and kept only in a bounded memory cache; repeated links reuse it and no attachment is created. Responses must be a supported raster image up to 8 MiB, with a 15-second request timeout. Unsupported or unavailable responses keep their original caption link.

Each Reader starts at most four distinct preview requests at a time. Unloading cancels active requests and drops queued work. Automatic image and source-icon previews use anonymous requests without Zotero's ambient cookies; images that require a logged-in session may retain their caption link instead.

Standalone Google source-icon links under `https://www.google.com/s2/favicons` or `https://google.com/s2/favicons`, with a valid `domain` or `domain_url` parameter, appear as 16-pixel favicon links. A following short plain-text site name (up to 100 characters, with optional bold or emphasis) is shown on the same line; headings, multiline prose, sentences ending in punctuation, and other links remain separate. Icons load lazily through the same bounded host cache. If fetching or decoding fails, the original link text remains available alongside the site name. The stored Markdown is unchanged. These source icons do not contribute to annotation or section image counts.

Ordinary Markdown images and recognized image-link previews show an **IMG** label beside the PDF or EPUB page annotation icon and in the sidebar header. SVG-only annotations show **SVG**, and Mermaid annotations show **MERMAID**. Mixed annotations combine the present source types in one label, such as **SVG · MERMAID** or **IMG · SVG · MERMAID**. Hover briefly over a page or sidebar label to see separate totals, such as “This annotation contains 2 images and 1 SVG diagram”. Hints follow Zotero's interface language (Chinese or English, with English fallback). Labels and hints let mouse input pass through to Zotero, and page popups do not add a duplicate label. Hints close on pointer leave, scrolling, key input, or window blur.

Counts describe image items in the rendered content. Deferred and failed image-link previews still count; discovering labels never downloads images. SVG and Mermaid counts include validated previews only, and omit source examples and rejected diagrams. Disabling SVG rendering leaves ordinary image labels available. Counts update after edits; outline labels report each section's own counts.

### Mermaid diagrams (Experimental)

Enable **Render Mermaid diagrams (Experimental)** in Settings to preview fenced code blocks whose language is exactly `mermaid`. This option is off by default and independent of SVG rendering; either sidebar or page-popup Markdown rendering must be enabled. Changes refresh open Readers. The original Mermaid source remains editable and no attachment is created.

Try the [copyable research workflow example](../examples/mermaid-samples.md), available in English and Chinese. Copy the complete Markdown block, including its `mermaid` fence, into an annotation comment.

Pele 1.7.0 is bundled locally, with no CDN or diagram service. This first version registers flowcharts (`graph` / `flowchart`), sequence, state, class, entity relationship, pie and mindmap diagrams. Other diagram types, invalid syntax or output outside the static SVG subset show an error and the original code block. Pele uses its own layout: Mermaid themes, layout configuration and HTML labels are not guaranteed to match Mermaid.js. Labels are text; LaTeX rendering in surrounding Markdown does not add math support inside diagrams.

Diagrams use a self-contained light background in both light and dark Zotero themes. Source colors are retained where supported. Smaller images keep their generated size and are centered; larger images shrink proportionally to the preview width, without changing the source direction. Click the image to use the existing viewer, zoom controls and panning. Scrolling over the ordinary preview keeps normal page scrolling. Generated diagrams have separate **MERMAID** counts and labels in the sidebar, on the page and in the outline; they do not also count as raw SVG.

Links, image resources, JavaScript callbacks and custom icon resolvers are disabled. Each Mermaid block is limited to 8,000 source characters and 128 flowchart edges. Generated SVG must also fit the existing limits: 32,000 characters, 512 elements, 32 nesting levels and 4096 × 4096 dimensions. A failed image load reveals the original Mermaid code. This experimental support does not promise full Mermaid.js feature compatibility.

### SVG diagrams (Experimental)

Enable **Render SVG diagrams (Experimental)** in Settings to preview static diagrams. The option is off by default and available when sidebar or page-popup Markdown rendering is enabled. Changes refresh open Readers. Zotero still saves the original Markdown and SVG text; no attachment or external image service is created.

SVG diagrams participate in the image labels described above. The sidebar label stays in the header when the comment expands; removing or disabling SVG previews updates the label to match the remaining image content.

When copying a whole AI reply, a diagram may arrive in a code block without a language label. Such blocks are also recognized when their entire contents form one complete SVG document, with optional whitespace, XML declaration and comments. The same SVG option and restrictions apply. Ordinary code, incomplete fragments, and blocks explicitly labeled `xml`, `html`, `text` or another language remain code. Use one of those labels when you want to display SVG source instead of a diagram.

Since v0.14.2, a complete raw SVG can also occupy the entire comment or appear on its own line or lines between Markdown paragraphs. Code fences and blank separators are optional; multiple consecutive standalone SVGs are supported. Inline SVG, SVG inside lists or blockquotes, and HTML-wrapped SVG are outside this support scope. The same SVG validation, image rendering and setting apply. Temporary rendering boundaries never add code fences to the saved source. Incomplete fragments remain text and do not consume later Markdown.

~~~~markdown
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 100">
  <rect x="10" y="10" width="300" height="80" rx="8" fill="#eff6ff"/>
  <text x="160" y="56" text-anchor="middle" font-size="18" fill="#1e293b">My diagram</text>
</svg>
```
~~~~

Images narrower than the preview retain their authored size and are centered. Larger images shrink proportionally to fit the preview width. Click an SVG image to open the same sanitized image in a viewer, initially fitted to the available space. SVG images use a zoom-in cursor and support Enter or Space when focused; focus returns to the image when the viewer closes. Use **− / +** to adjust the size; the current percentage is shown beside the controls. The mouse wheel also zooms within the image area. The image and viewer grow or shrink together, with enough room retained for the unscaled controls. The viewer stops growing at the Reader edges; larger images then support wheel zoom around the pointer, drag panning and scrollbars. **Fit** is the single reset button: it restores the original size when the diagram fits, or shrinks it to show the entire diagram within the Reader. Zoom ranges from 1% to 400%, with rendered dimensions capped at 8192 pixels per side for large diagrams. Close it with **Close**, Escape, or the backdrop. Tab and Shift+Tab stay inside the viewer. Click text or blank preview space outside the SVG image to edit the source. Other Markdown images keep the existing source-editing workflow.

Supported SVG includes basic shapes, paths (including compact coordinates), groups, text/tspan, local arrow markers, local linear/radial gradients, and restricted embedded WOFF2 fonts. Use presentation attributes such as `fill`, `stroke`, and `font-size`, or the simple element/class rules described below. Text/tspan may also use `style="white-space: pre;"`, and `direction="ltr"` or `direction="rtl"` is supported. General inline styles, embedded HTML, external resources, `use`, animation, filters, nontrivial masks, document declarations and foreign namespaces are unsupported. SVG labels are literal text; LaTeX is rendered only in the surrounding Markdown. Image labels cannot be selected as Markdown text.

Static clipping supports `<clipPath>` containing direct `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon` or `path` children, plus optional `title` and `desc`. Apply `clip-path="url(#id)"` through an attribute or supported element/class rule; `none` disables clipping. `clipPathUnits` accepts `userSpaceOnUse` (the default) or `objectBoundingBox`. Each reference must resolve to a clipping path in the same SVG. References within clipping sources, nested clipping paths, text-based clipping, external URLs and `use` remain unsupported. This preserves rounded bars and other clipped shapes without changing the source or inserting SVG nodes into the Reader.

The root `<svg>` may use `role="img"`, `aria-label`, `aria-labelledby` and `aria-describedby`. Reference lists allow up to 16 simple IDs of existing elements in the same SVG; URLs and missing targets are rejected. The preview resolves their plain text into the HTML image's alternative text (`alt`) and description tooltip (`title`), and the larger-image viewer retains both. Names prefer `aria-labelledby`, then `aria-label`, then the SVG title; descriptions prefer `aria-describedby`, then the SVG description. Direct labels and resolved image text are bounded to 1,024 characters; the existing SVG-title fallback stays at 160. These root attributes are removed only from the image copy after validation. Other roles, nested accessibility attributes and interactive ARIA states remain outside the static-image scope.

Inside `<style>`, use simple SVG element selectors such as `text` and `rect`, class selectors such as `.node`, or comma groups such as `text, .label`. Element names come from the existing SVG element allowlist and are case-sensitive. These rules may set supported fill, stroke, opacity, font, text alignment and local marker properties; rectangle rules may also set the `rx` and `ry` corner geometry properties. For example, `text { font-family: sans-serif; }` styles all text elements, while `.node { fill: #fff; stroke: #334155; rx: 16; ry: 16; }` applies to `<rect class="node" .../>`. Class selectors outrank element selectors, and later declarations win at equal specificity; both outrank presentation attributes on the same element. A mixed group uses the most specific matching selector. Normal SVG inheritance is preserved. Class names use ASCII letters, digits, `_` and `-`, start with a letter or `_`, and are at most 64 characters long. Comments are supported. Rules are expanded into attributes only in the preview copy, and removed from the image stylesheet; saved SVG remains unchanged. ID, universal, namespace, compound or descendant selectors, pseudo-classes, CSS variables, `!important`, escapes, general at-rules and unsupported properties are rejected. Element and class rules share a limit of 256 rules and 1,024 declarations, with at most 16 selectors per group and 16 classes per element.

Supported element/class rules also accept a restricted `font` shorthand, for example `.title { font: bold 24px "Microsoft YaHei", sans-serif; }`. Specify a nonnegative numeric size in `px`, `pt`, `em` or `%` (unitless zero is also accepted), followed by a quoted or simple font-family list. Up to two optional style/weight tokens may precede the size in either order: `normal`, `italic` or `oblique` for style; `normal`, `bold`, `bolder`, `lighter` or `100`–`900` in steps of 100 for weight. The preview expands each shorthand into four validated attributes; omitted style and weight reset to `normal`, and declaration order is preserved. These four longhands count toward the 1,024-declaration limit. Line-height syntax, font variants/stretch, system-font shorthands, CSS-wide keywords and functions are unsupported and fall back to the original source.

For basic AI and drawing-tool exports, the preview can ignore a root `version` attribute, a root style containing only `max-width:100%`, empty metadata/stylesheets, and empty masks that are not referenced. Copied non-breaking spaces are normalized only in tag syntax; labels and quoted values are preserved. These adjustments affect only the preview, leaving the saved source intact. This is partial export compatibility, not support for every Excalidraw export.

Embedded fonts require `@font-face` with a simple `font-family` and one `src: url(data:font/woff2;base64,...)`; `format("woff2")`, basic `font-weight`, and `font-style` descriptors are optional. These font rules may share a stylesheet with supported element/class rules. Each SVG may contain up to four font faces, at most 8 KiB of decoded font data per face and 16 KiB combined. Only single-font WOFF2 files without auxiliary metadata/private blocks are supported. Fonts remain inside the SVG image and are not installed or registered in the Reader. Unsupported declarations and fonts outside these limits show a reason and the original source.

Rendering has three outcomes: a complete preview, a compatibility preview with a persistent warning, or the original source with a reason. The compatibility path can omit only `text-rendering`, `shape-rendering` and `cursor` values consisting of one simple keyword, in presentation attributes or supported element/class rules. The warning lists the omitted properties and their total count; the larger-image viewer retains the same warning. This can change text/edge appearance. It never silently removes arbitrary properties or drawing elements. Functions, URLs and `!important` in these hints are rejected. Every original declaration, including unused, overridden and omitted declarations, is inspected and counts toward the existing limits. Unsupported geometry, transforms, fonts, references, meaningful styles, malformed CSS and unsafe content continue to fall back to source.

Each SVG document is limited to 32,000 source characters, 512 elements, 32 nesting levels and image/viewBox dimensions of at most 4096 × 4096. A viewBox or numeric width and height is required. Inputs that fail validation show a short reason and the escaped code block. A failed image load also reveals the original code and hides the compatibility warning. To generate compatible diagrams with an AI tool, request a fenced `svg` block or complete standalone SVG with a viewBox, basic shapes and text, styles expressed as attributes or simple element/class rules, and no external resources.

Try the [six fenced SVG samples](../examples/svg-samples.md) or [six raw SVG samples](../examples/svg-raw-samples.md), including the five examples from issue #3. Each guide provides copyable annotation comments, expected results and a manual checklist.

### Highlight colors

Use `==text==` for the default yellow highlight. Put one supported color suffix immediately after the closing `==` to select another preset:

```markdown
==Default yellow==
==Risk=={.red}
==Important=={.orange}
==Confirmed=={.green}
==Information=={.blue}
==Idea=={.purple}
==Secondary=={.gray}
```

The supported suffixes are `.yellow`, `.red`, `.orange`, `.green`, `.blue`, `.purple`, and `.gray`. Arbitrary classes, multiple classes, style attributes, and custom color values are not interpreted. Unknown or detached suffixes remain visible as ordinary text.

The `{.red}` notation borrows the attribute-suffix convention used by [`markdown-it-attrs`](https://github.com/arve0/markdown-it-attrs) in the markdown-it ecosystem, where `.red` denotes a class name. This is a Markdown extension, not standard Markdown syntax. This add-on implements only a single preset color suffix for highlights, without general-purpose attribute support.

## Installation

Download `zotero-annotation-markdown.xpi` from the [latest release](https://github.com/qrkks/zotero-annotation-markdown/releases/latest). In Zotero, open **Tools → Plugins**, then drag the `.xpi` file into the Plugins window.

If you already have [Add-on Market for Zotero](https://github.com/syt2/zotero-addons) installed, search for **Zotero Annotation Markdown** in the marketplace and install it.

## Settings

Open Zotero Settings and select the **Annotation Markdown** pane. In the **General** group at the bottom, **Settings page language** offers **Follow Zotero (default)**, **English** and **简体中文**, in that order. A selection applies immediately and is remembered when the page reopens, without changing Zotero’s interface language or other plugin settings. It affects this settings page; Reader controls keep their existing language behavior. To add another language or improve wording, see the [translation contribution guide](localization.md).

The available settings control:

- Markdown rendering for sidebar annotation comments;
- Markdown rendering for page annotation popups, disabled by default;
- pasting clipboard content into comments as plain text, recommended for AI responses so Markdown remains editable without imported rich-text formatting or hidden HTML;
- using the fast comment editor, enabled by default with Zotero's native editor available as a fallback;
- LaTeX math rendering;
- math rendering output: standard rendering by default, or optional native MathML;
- automatically previewing standalone image links while keeping the original link, enabled by default;
- showing a floating outline for annotations with multiple headings, enabled by default;
- supplementing eligible outline heading groups with hierarchical numbers, disabled by default;
- respecting existing heading numbers with a nested smart setting, enabled by default when heading numbers are shown;
- adjusting floating outline text size independently from 80% to 200%, with 100% preserving the previous size;
- adding a `todo` annotation tag when a saved comment contains a `todo:`, `todo：`, `t:`, or `t：` directive, disabled by default;
- optionally removing the lowercase `todo` annotation tag after the directive is removed and the comment is saved, disabled by default and requiring automatic tagging;
- preview font size from 80% to 200%;
- annotation rendering strategy;
- experimental acceleration when clearing tag filters in very large annotation lists, disabled by default.

**Render sidebar annotation comments as Markdown** and **Render page annotation popups as Markdown** are peer switches. Either can be enabled on its own, or both can be enabled or disabled. Sidebar rendering defaults on; popup rendering defaults off. Their saved choices are retained independently. Both use the same preview font size, LaTeX settings, and math output. The rendering strategy applies to sidebar comments; popups render immediately when enabled.

**Math rendering** in **Reader Annotations** offers **KaTeX HTML + MathML (default)** and **Native MathML only**. The default uses KaTeX HTML for formula appearance and includes MathML for accessibility. Native MathML can reduce formula rendering cost in annotations with many formulas; it uses Zotero's native math layout, so spacing, height, and typography may differ. The option was validated on Windows with Zotero 10.0.5 and 10.0.6. Changing it refreshes open Readers and preserves the saved LaTeX source. Select **KaTeX HTML + MathML (default)** to switch back at any time. Formula rendering is part of Markdown previews. When both sidebar and popup rendering are off, the formula checkbox and output picker are disabled while retaining their saved choices. Enabling either rendering scope restores the formula checkbox; the output picker also requires formula rendering to be on.

The rendering strategies are:

- **Automatic (recommended):** pre-renders smaller annotation sets and uses viewport-lazy rendering for larger sets.
- **Render all annotations:** schedules all annotation previews for rendering.
- **Render near the viewport:** renders annotations as they approach the visible sidebar region.

**Accelerate clearing tag filters in very large annotation lists (Experimental)** probes Reader compatibility instead of requiring a specific Zotero version. The hook still requires React 18.3.1, the expected APIs and annotation-component structure, writable component metadata, and consistent row components. Enable the option before applying tag filters to a fully loaded annotation list. Acceleration requires cached exact heights for at least 100 unselected native rows; the add-on records these heights before the list narrows. Relaxing an active tag filter can then restore distant rows as equal-height placeholders and materialize the complete native rows near the viewport or when selected. It does not accelerate the first opening of a Reader. Missing height data or an incompatible Reader structure automatically uses Zotero's native list. If initialization throws after installing a hook, it restores the original component and cleans up the partial runtime. Turning the option off restores placeholder rows to native rows in small asynchronous batches. Removing the Zotero version restriction does not establish performance gains on every version.

Settings are saved automatically. Markdown preview font size is in **Reader Annotations**, beside the rendering options. If the reader does not reflect a changed setting, close and reopen that reader or restart Zotero.

## Preview and editing states

When an annotation is not being edited, its comment is shown as a rendered preview. Selecting a sidebar comment opens the faster source editor by default; changes save when focus leaves the editor or when Escape is pressed. Disable **Use the fast annotation comment editor** to restore Zotero's native sidebar editing path. Collapsed sidebar annotations retain Zotero's compact presentation.

Reloading or disabling the add-on, or switching off all Markdown rendering, also attempts to save the fast-editor draft before cleanup. If saving fails, the textarea and an unsaved-status message remain available. Press Escape to retry, or copy the draft before closing the Reader. Unsaved text is not treated as committed content.

If Zotero replaces the edited row before a save fails, the unsaved draft appears in a small recovery editor. Retry saving or copy the draft before closing the Reader.

Enable **Render page annotation popups as Markdown** to render page annotation popup comments as Markdown. It is an independent option and is off by default. When disabled, popup sizing, positioning, display, and preview rendering remain fully native. Fast editing follows **Use the fast annotation comment editor** independently: a newly opened empty popup enters the fast textarea after Zotero's layout settles, while clicking existing popup content enters it on demand. The textarea saves once on blur or Escape; disabling fast editing or lacking Reader update capability keeps Zotero's native popup editor. When Markdown popup rendering is enabled, popups use a stable wider width that shrinks for narrow Reader windows, and the preview adds comfortable inner spacing. Long comments scroll within a viewport-bounded area instead of being clipped; dragging or clicking that scrollbar keeps the preview open. The popup stays transparent until the current annotation preview has rendered and its geometry is stable. On initial opening and annotation switches, it waits for the new content and positions the final popup size at the current annotation, avoiding a later jump after expensive formula rendering. Empty comments that automatically enter the fast editor also wait for the textarea size to settle before appearing.

If the installed Zotero version does not expose the Reader annotation update capability required by the fast editor, the add-on leaves the native editor in control automatically.

The add-on never replaces the Markdown source stored by Zotero with generated HTML.

The **Annotation Tags** settings group provides two independent, peer options: **Automatically add tags from todo directives** and **Automatically clean up tags from todo directives**. Both are off by default. Enable either option or both; changing an option does not scan older annotations.

With automatic adding enabled, a newly created annotation or saved comment edit adds tags from line-leading directives. `t:` is short for `todo:`. Indentation and English or Chinese colons are allowed; directive prefixes are case insensitive, such as `TODO:` or `T：`.

| Example comment directive | Tags added |
| --- | --- |
| `t: Read the paper` | `todo` |
| `t/review: Check the equation` | `todo`, `todo/review` |
| `todo/paper/method：Add details` | `todo`, `todo/paper/method` |

A comment can contain multiple directives; tags are deduplicated. The comment source remains unchanged. Category spelling and case are preserved, with whitespace trimmed from each path segment; empty categories, repeated slashes and trailing slashes are not valid directives. An existing root todo tag in any letter case prevents another root tag being added; full path tags are case sensitive. Paths are stored as ordinary tags, without intermediate ancestor tags or a tree display in Zotero. The additional `todo` root tag lets you filter all pending tasks together.

With automatic cleanup enabled, a saved comment edit removes only tags required by old directives but no longer needed by the new comment. Keep `todo` while any valid directive remains on that annotation, and keep a full path while any directive still uses it. In cleanup-only mode, changing `t/method:` to `t/results:` removes `todo/method` without adding `todo/results`. Tag-only edits, new annotations without directives, and edits to comments that never had directives do not run cleanup. Other tags are never removed just because they start with `todo/`.

Zotero does not record whether a particular tag was added by the plugin or manually; cleanup can therefore remove manually added tags with the same names. Uppercase root tags such as `TODO` are left untouched. On the first upgrade from older versions, a stored cleanup choice that was inactive because automatic adding was off is switched off. Later explicit cleanup-only choices are preserved.

## Floating outline

When the selected annotation contains at least two Markdown headings, a compact **Outline** button stays fixed beside the annotation-sidebar viewport, so it remains available after the start of a long annotation has scrolled away. It prefers the open space to the right of the sidebar and scrollbar; at narrow widths it moves inside and opens to the left. The outline includes `H1` through `H6`, preserves their hierarchy, and highlights the section nearest the top of the annotation sidebar. Choosing an entry smoothly scrolls only that sidebar to its heading; it does not enter comment editing or change the selected annotation.

Sections containing images show a small `IMG`, `SVG`, `MERMAID`, or combined badge after their outline title. Hover over the badge or entry to see separate image, SVG and Mermaid counts. Each image belongs only to its nearest preceding heading; parent headings do not inherit badges, and images before the first heading are not assigned to a section. Deferred or failed image-link previews still count; code examples and SVGs that fall back to code do not count. Badges update when the preview changes, in both the sidebar and page annotation popups. Clicking a badge still navigates to the section heading. Long titles truncate before the badge, keeping it visible; the Markdown source and body headings remain unchanged.

Outline controls and image count hints follow Zotero's interface language: Chinese and English are included, with English fallback for other languages. The `IMG`, `SVG` and `MERMAID` labels are language-neutral.

The outline is enabled by default and can be disabled with **Show a floating outline for annotations with multiple headings** in the **Floating Outline** settings group. **Outline font size** ranges from 80% to 200%, with 100% preserving the previous size. It is separate from Markdown preview font size and updates open Readers immediately. The panel widens when the text is enlarged, as space allows. The outline starts closed for new installations. Opening or closing it is remembered independently across annotations, Reader tabs, and Zotero restarts, so disabling and later re-enabling the feature preserves that choice. An annotation with fewer than two headings has no outline. Entering comment editing hides the outline temporarily, then restores the remembered state when the rendered preview returns.

The child setting **Show heading numbers** is off by default. Enabling it adds `1`, `1.1`, `1.1.1`, and so on to eligible outline heading groups in both the sidebar and page annotation popups. Numbers restart for each annotation. Heading levels present anywhere in that annotation have a consistent numbering depth, starting with the shallowest level; levels absent throughout are skipped. A missing parent reserves its first number without adding an outline entry or a zero: for example, eligible unnumbered `H2` headings before the first `H1` become `1.1`, `1.2`, and so on, then the first `H1` is `2`. The setting updates open Readers immediately and only adds a prefix in the outline, preserving the Markdown source, rendered headings and formulas. Disabling the outline grays out this setting while retaining its saved choice; the numbering and open/closed preferences remain independent.

The nested **Respect existing numbering** setting is on by default. Turning it off adds structural numbers to every outline heading, including titles with an authored number: for example, `五、结果` can appear as `6 五、结果`. The authored text is preserved in both modes. Turning off heading numbers or the outline grays out the smart setting while retaining its saved choice. All changes take effect in open Readers immediately.

With the smart setting on, titles beginning with a clear ordinal such as `一、`, `（一）`, `第一章`, `1. `, `1、`, `(1)`, or `1.2. ` keep their authored number. Fullwidth forms and ordinals inside bold text or links are recognized. Adjacent sibling headings under the same parent beginning with `1 Title`, then `2 Title`, also establish an authored sequence. Descendant headings may appear between them, but a different parent or an unnumbered sibling breaks the sequence. A clear ordinal or such a sequence makes all headings in that sibling group and all their descendants keep their original titles without automatic prefixes, including siblings that appear earlier. Groups follow the existing outline hierarchy and share the same parent; unrelated chapters remain eligible. If a highest-level heading has an authored ordinal, the entire annotation stops receiving automatic prefixes. For example, `第三章 结果` and all its siblings and descendants keep their original titles, avoiding a mismatch between an authored chapter number and generated subsection numbers. Headings retain their structural positions without adopting authored values. An isolated `1 Title`, numbers that do not start at `1` or are not consecutive, leading zeros such as `01`, decimal prefixes such as `1.2 Parameters`, dates, leading formulas, and leading code examples still do not independently trigger group suppression and receive automatic numbers when their branch is eligible.

## Sidebar positioning

Selecting an annotation from the sidebar or document page uses Zotero's native smooth scrolling. When a single selected annotation is taller than the sidebar viewport, its beginning aligns near the top with a 2px inset, whether you navigate forward or backward. Short annotations keep their native positioning. Manual scrolling does not automatically return to the selected annotation.

Pressing **Escape** saves and exits the fast editor. If any part of the annotation remains visible after the preview returns, the add-on keeps the current position rather than returning to the beginning. If the whole annotation is outside the viewport, it makes one smooth scroll to the same 2px top inset, within the sidebar's scroll limits. New scrolling, clicks, typing, focus changes, or another selection cancel pending recovery.

Clicking elsewhere also saves, but ordinary blur does not bring the previous annotation back into view. This lets you continue to another annotation, the document page, or another control.

## Why the replacement editor can be faster

In real-reader comparisons, editing became progressively slower in a heavily annotated book as the sidebar accumulated many annotation rows and tags. Turning off the replacement editor brought the delay back, while enabling it made typing responsive again. This isolates the slowdown to Zotero's native editing path in that workload, but it does not prove that tags alone are the cause or identify one specific Zotero internal function.

Zotero's native comment editor participates in host-controlled selection, focus, editor component state, and sidebar layout. That work can become expensive when the surrounding sidebar is large and complex. The add-on avoids putting each keystroke through that native editing UI:

1. It mounts one lightweight textarea only for the comment being edited and leaves surrounding annotation previews connected.
2. It pauses its own Markdown rendering work while typing and keeps editor keyboard events inside the textarea.
3. On blur or Escape, it sends the final Markdown source once through Zotero's annotation manager.
4. It then refreshes only the edited comment and preserves the visible sidebar position.

The add-on does not create a separate comment database or bypass Zotero's stored annotation model. If the required save capability is unavailable, or if the preference is disabled, Zotero's native editor remains in control.

## Compatibility

The current implementation declares support for Zotero Desktop 9.0 through 11.0.x. Release validation prioritizes the latest Zotero 11 version. Zotero 9 remains supported on a best-effort basis and can use the native-editor fallback if the fast-editor integration is unavailable.

The reader sidebar DOM is not a fully stable public API. Real-Zotero validation should be repeated after Zotero updates, even when automated tests pass.
