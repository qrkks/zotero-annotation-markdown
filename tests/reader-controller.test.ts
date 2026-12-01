import { describe, expect, test, vi } from "vitest";
import { createAnnotationSidebarAdapter } from "../src/annotation-sidebar-adapter.ts";
import { createReaderController } from "../src/reader-controller.ts";
import { intersectionObserverMock, mutationObserverMock, type FixtureIntersectionCallback, type FixtureMutationCallback, type ObserverSpies } from "./helpers/observers.ts";
import { fixtureRect, queryElement, requireElement, requireValue } from "./helpers/dom.ts";
import { createSettingsStub, missingIntersectionObserver, missingMutationObserver } from "./helpers/stubs.ts";

describe("createReaderController", () => {
  test.each(["stop", "disable rendering"])("commits a changed fast-editor draft before %s", async action => {
    document.body.innerHTML = '<div data-annotation-id="a1" class="annotation selected"><div class="comment"><div class="content">old source</div></div></div>';
    let enabled = true;
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({ document, isFastEditorEnabled: () => true, commitComment });
    const controller = createReaderController({
      reader: { document }, adapter,
      renderer: { render: source => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => enabled, isPopupEnabled: () => false }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    try {
      await controller.start();
      expect(adapter.showSourceForEditing(queryElement(document, ".comment", HTMLElement))).toBe(true);
      queryElement(document, "textarea", HTMLTextAreaElement).value = "changed draft";
      if (action === "stop") controller.stop();
      else { enabled = false; controller.refresh?.(); }
      expect(commitComment).toHaveBeenCalledExactlyOnceWith("a1", "changed draft");
      expect(document.querySelector("textarea")).toBeNull();
    } finally { controller.stop(); }
  });

  test.each(["stop", "disable rendering"])("retains a failed draft and allows retry after %s", async action => {
    document.body.innerHTML = '<div data-annotation-id="a1" class="annotation selected"><div class="comment"><div class="content">old source</div></div></div>';
    let enabled = true;
    const commitComment = vi.fn(() => false);
    const adapter = createAnnotationSidebarAdapter({ document, isFastEditorEnabled: () => true, commitComment });
    const controller = createReaderController({
      reader: { document }, adapter,
      renderer: { render: source => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => enabled, isPopupEnabled: () => false }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    try {
      await controller.start();
      adapter.showSourceForEditing(queryElement(document, ".comment", HTMLElement));
      const textarea = queryElement(document, "textarea", HTMLTextAreaElement);
      textarea.value = "recoverable draft";
      if (action === "stop") controller.stop();
      else { enabled = false; controller.refresh?.(); }
      expect(textarea.isConnected).toBe(true);
      expect(textarea.value).toBe("recoverable draft");
      expect(queryElement(document, ".content").textContent).toBe("old source");
      commitComment.mockReturnValue(true);
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      expect(commitComment).toHaveBeenLastCalledWith("a1", "recoverable draft");
      expect(document.querySelector("textarea")).toBeNull();
    } finally { commitComment.mockReturnValue(true); controller.stop(); }
  });

  test("lets outline controls receive pointerdown instead of consuming it at root capture", async () => {
    document.body.innerHTML = "";
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    await controller.start();

    const outline = document.createElement("nav");
    outline.setAttribute("data-annotation-markdown-outline", "true");
    const button = document.createElement("button");
    outline.append(button);
    document.body.append(outline);
    const targetPointerDown = vi.fn();
    button.addEventListener("pointerdown", targetPointerDown);

    button.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerType: "mouse"
    }));

    expect(targetPointerDown).toHaveBeenCalledOnce();
    controller.stop();
  });

  test("renders comments during the initial render pass when enabled", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**bold**</div></div>`;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source.toUpperCase()}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: window.MutationObserver
    });

    controller.start();

    const comment = queryElement(document, ".comment", HTMLElement);
    expect(comment.hidden).toBe(false);
    expect(queryElement(comment, "[data-annotation-markdown-source-node]", HTMLElement)?.hidden).toBe(true);
    expect(comment.querySelector(".annotation-markdown-rendered")?.innerHTML).toBe("<p>**BOLD**</p>");
    controller.stop();
  });

  test("renders a page-selected annotation before its dormant editor receives focus", async () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="true">**selected**</div>
          </div>
        </div>
      </div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();

    expect(render).toHaveBeenCalledWith("**selected**");
    expect(document.querySelector(".annotation-markdown-rendered")?.innerHTML).toBe("<p>**selected**</p>");
    controller.stop();
  });

  test("keeps popup rendering native while Markdown rendering is disabled but allows fast editing", async () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation">
        <div class="comment"><div class="content">**sidebar**</div></div>
      </div>
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="p1" class="content" contenteditable="true">**popup**</div>
          <div class="renderer"></div>
        </div>
      </div></div></div>
    `;
    let popupEnabled = false;
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPopupEnabled: () => popupEnabled
      }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver,
      styleText: ".annotation-markdown-rendered { display: block; }"
    });

    await controller.start();
    const popup = queryElement(document, ".annotation-popup");
    const popupComment = queryElement(popup, ".comment");
    const nativeEditor = queryElement(popup, ".editor", HTMLElement);
    expect(document.documentElement.hasAttribute("data-annotation-markdown-popup-enabled")).toBe(false);
    expect(document.querySelector("[data-annotation-id='a1'] [data-annotation-markdown-preview='true']")).not.toBeNull();
    expect(popupComment.querySelector("[data-annotation-markdown-preview='true']")).toBeNull();
    expect(nativeEditor.hidden).toBe(false);
    expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
    queryElement(nativeEditor, ".content").dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true })
    );
    expect(popupComment.querySelector("[data-annotation-markdown-fast-editor='true']")).not.toBeNull();
    expect(nativeEditor.hidden).toBe(true);
    expect(adapter.closeActiveFastEditor()).toBe(true);
    expect(nativeEditor.hidden).toBe(false);

    popupEnabled = true;
    requireValue(controller.refresh).call(controller);
    expect(document.documentElement.getAttribute("data-annotation-markdown-popup-enabled")).toBe("true");
    expect(popupComment.querySelector("[data-annotation-markdown-preview='true']")).not.toBeNull();
    expect(nativeEditor.hidden).toBe(true);

    popupEnabled = false;
    requireValue(controller.refresh).call(controller);
    expect(document.documentElement.hasAttribute("data-annotation-markdown-popup-enabled")).toBe(false);
    expect(popupComment.querySelector("[data-annotation-markdown-preview='true']")).toBeNull();
    expect(nativeEditor.hidden).toBe(false);
    expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
    controller.stop();
  });

  test("restores the native empty popup shell after fast editing with popup rendering disabled", async () => {
    document.body.innerHTML = `
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="p1" class="content" contenteditable="true" placeholder="Add comment"></div>
          <div class="renderer">Add comment</div>
        </div>
      </div></div></div>
    `;
    const commitComment = vi.fn(() => true);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({
        document,
        isFastEditorEnabled: () => true,
        commitComment
      }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPopupEnabled: () => false
      }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();
    const nativeEditor = queryElement(document, ".annotation-popup .editor", HTMLElement);
    queryElement(nativeEditor, ".content").dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true })
    );
    const textarea = queryElement(document, ".annotation-popup [data-annotation-markdown-fast-editor='true'] textarea", HTMLTextAreaElement);
    textarea.value = "first comment";
    textarea.dispatchEvent(new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Escape"
    }));

    expect(commitComment).toHaveBeenCalledOnce();
    expect(commitComment).toHaveBeenCalledWith("p1", "first comment");
    expect(nativeEditor.hidden).toBe(false);
    expect(document.querySelector(".annotation-popup [data-annotation-markdown-preview='true']"))
      .toBeNull();
    controller.stop();
  });

  test("saves a popup edit once and refreshes every representation of the annotation", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="ABC12345" class="annotation">
        <div class="comment"><div class="content">**old**</div></div>
      </div>
      <div class="annotation-popup">
        <div class="preview">
          <div class="comment">
            <div class="editor">
              <div class="editor-toolbar"><button>Bold</button></div>
              <div id="ABC12345" class="content" contenteditable="true" tabindex="-1">**old**</div>
              <div class="renderer"></div>
            </div>
          </div>
        </div>
      </div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const commitComment = vi.fn(() => true);
    const repositionPopups = vi.fn();
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const controller = createReaderController({
      reader: {
        document,
        _internalReader: { _views: [{ _repositionPopups: repositionPopups }] }
      },
      adapter,
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();

    const comment = queryElement(document, ".annotation-popup .comment");
    // Initial preview positioning is separate from an existing-comment save.
    repositionPopups.mockClear();
    const editor = queryElement(comment, ".editor", HTMLElement);
    const content = queryElement(comment, ".content");
    const nativeInput = vi.fn();
    content.addEventListener("input", nativeInput);
    const preview = queryElement(comment, "[data-annotation-markdown-preview='true']");
    expect(render).toHaveBeenCalledWith("**old**");
    expect(editor.hidden).toBe(true);
    expect(preview?.innerHTML).toBe("<p>**old**</p>");

    preview.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    vi.runAllTimers();

    const fastEditor = queryElement(comment, "[data-annotation-markdown-fast-editor='true']", HTMLElement);
    const textarea = queryElement(fastEditor, "textarea", HTMLTextAreaElement);
    expect(document.activeElement).toBe(textarea);
    expect(editor.hidden).toBe(true);
    textarea.value = "**new**";
    textarea.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      inputType: "insertText"
    }));
    expect(nativeInput).not.toHaveBeenCalled();
    expect(commitComment).not.toHaveBeenCalled();

    queryElement(document, "#outside", HTMLElement).focus();
    vi.runAllTimers();

    expect(commitComment).toHaveBeenCalledOnce();
    expect(commitComment).toHaveBeenCalledWith("ABC12345", "**new**");
    expect(render).toHaveBeenLastCalledWith("**new**");
    expect(editor.hidden).toBe(true);
    expect(comment.querySelector("[data-annotation-markdown-preview='true']")?.innerHTML)
      .toBe("<p>**new**</p>");
    expect(document.querySelector("[data-annotation-id='ABC12345'] [data-annotation-markdown-preview='true']")?.innerHTML)
      .toBe("<p>**new**</p>");
    expect(repositionPopups).not.toHaveBeenCalled();

    controller.stop();
    vi.useRealTimers();
  });

  test.each([
    ["eager", true, false], ["eager", false, false], ["lazy", true, false], ["lazy", false, false],
    ["eager", true, true], ["eager", false, true], ["lazy", true, true], ["lazy", false, true]
  ] as const)("refreshes a restored sidebar after saving a popup with %s rendering (popup=%s, delayed source=%s)", async (strategy, popupEnabled, delayedSource) => {
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-sidebar-annotation-id="a1" class="annotation">
        <div class="comment"><div class="content">**old**</div></div>
      </div>
      <div class="annotation-popup"><div class="preview"><div class="comment"><div class="editor">
        <div id="a1" class="content" contenteditable="true">**old**</div><div class="renderer"></div>
      </div></div></div></div>`;
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const IntersectionObserver = intersectionObserverMock(function (callback) {
      visibilityCallback = callback;
      return { observe() {}, unobserve() {}, disconnect() {} };
    });
    const sidebar = queryElement(document, "[data-sidebar-annotation-id]");
    const sidebarComment = queryElement(sidebar, ".comment");
    const popup = queryElement(document, ".annotation-popup .comment", HTMLElement);
    const popupContent = queryElement(popup, ".content");
    const commitComment = vi.fn((_id, source: string) => {
      popupContent.textContent = source;
      return true;
    });
    const adapter = createAnnotationSidebarAdapter({ document, isFastEditorEnabled: () => true, commitComment });
    const controller = createReaderController({ reader: { document }, adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true, isPopupEnabled: () => popupEnabled, getRenderStrategy: () => strategy }),
      MutationObserver: window.MutationObserver, IntersectionObserver });
    try {
      await controller.start();
      requireValue(visibilityCallback)([{ target: sidebarComment, isIntersecting: true }]);
      expect(queryElement(sidebarComment, ".annotation-markdown-rendered").innerHTML).toBe("<p>**old**</p>");

      // The outline/tags tab hides the sidebar representation while a page
      // popup edits the same annotation. Only the popup acknowledges the save.
      sidebar.remove();
      adapter.tryShowFastEditorForTarget(popupContent);
      const textarea = queryElement(popup, "textarea", HTMLTextAreaElement);
      textarea.focus();
      textarea.value = "**new**";
      queryElement(document, "#outside", HTMLElement).focus();
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(commitComment).toHaveBeenCalledExactlyOnceWith("a1", "**new**");
      expect(adapter.getSourceText(popup)).toBe("**new**");

      // React's native source effect catches up, but the old plugin preview
      // and its cached source survive until the annotations tab returns.
      if (!delayedSource) queryElement(sidebarComment, ".content").textContent = "**new**";
      document.body.append(sidebar);
      if (delayedSource) {
        await new Promise(resolve => setTimeout(resolve, 0));
        queryElement(sidebarComment, ".content").textContent = "**new**";
      }
      await vi.waitFor(() => {
        expect(queryElement(sidebarComment, ".annotation-markdown-rendered").innerHTML).toBe("<p>**new**</p>");
      });
      expect(sidebarComment.getAttribute("data-annotation-markdown-source")).toBe("**new**");
    } finally { controller.stop(); }
  });

  test("turns a newly focused empty popup into a fast editor after the host layout settles", async () => {
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const callbacks: Array<(FrameRequestCallback)> = [];
    window.requestAnimationFrame = (callback) => {
      callbacks.push(callback);
      return callbacks.length;
    };
    document.body.innerHTML = `
      <div data-sidebar-annotation-id="ABC12345" class="annotation selected">
        <div class="comment"><div class="content">sidebar copy</div></div>
      </div>
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="ABC12345" class="content" contenteditable="true" placeholder="Add comment"></div>
          <div class="renderer">Add comment</div>
        </div>
      </div></div></div>
    `;
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    try {
      await controller.start();
      const popupContent = queryElement(document, ".annotation-popup .content", HTMLElement);
      popupContent.focus();

      expect(callbacks).toHaveLength(1);
      expect(document.querySelector("[data-annotation-markdown-fast-editor='true']"))
        .toBeNull();
      expect(queryElement(document, ".annotation-popup .renderer").textContent)
        .toBe("Add comment");

      requireValue(callbacks.shift())(0);
      expect(callbacks).toHaveLength(1);
      expect(document.querySelector("[data-annotation-markdown-fast-editor='true']"))
        .toBeNull();

      requireValue(callbacks.shift())(16);

      expect(document.querySelector(".annotation-popup [data-annotation-markdown-fast-editor='true']"))
        .not.toBeNull();
      expect(document.querySelector("[data-sidebar-annotation-id] [data-annotation-markdown-fast-editor='true']"))
        .toBeNull();

      expect(callbacks).toHaveLength(1);
      requireValue(callbacks.shift())(32);
      expect(document.activeElement).toBe(
        document.querySelector(".annotation-popup [data-annotation-markdown-fast-editor='true'] textarea")
      );
    } finally {
      controller.stop();
      window.requestAnimationFrame = originalRequestAnimationFrame;
    }
  });

  test("cancels empty popup takeover when focus moves elsewhere while the host settles", async () => {
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const originalCancelAnimationFrame = window.cancelAnimationFrame;
    const callbacks = new Map();
    let nextFrame = 0;
    window.requestAnimationFrame = (callback) => {
      nextFrame += 1;
      callbacks.set(nextFrame, callback);
      return nextFrame;
    };
    window.cancelAnimationFrame = (frame) => callbacks.delete(frame);
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="ABC12345" class="content" contenteditable="true" placeholder="Add comment"></div>
          <div class="renderer">Add comment</div>
        </div>
      </div></div></div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({
        document,
        isFastEditorEnabled: () => true,
        commitComment: vi.fn(() => true)
      }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    try {
      await controller.start();
      queryElement(document, ".annotation-popup .content", HTMLElement).focus();
      expect(callbacks).toHaveLength(1);

      queryElement(document, "#outside", HTMLElement).focus();

      expect(callbacks).toHaveLength(0);
      expect(document.querySelector("[data-annotation-markdown-fast-editor='true']"))
        .toBeNull();
    } finally {
      controller.stop();
      window.requestAnimationFrame = originalRequestAnimationFrame;
      window.cancelAnimationFrame = originalCancelAnimationFrame;
    }
  });

  test("repositions a popup after an empty fast editor saves its first preview", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <div class="annotation-popup" style="transform: translate(45px, 90px)"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="ABC12345" class="content" contenteditable="true" placeholder="Add comment"></div>
          <div class="renderer">Add comment</div>
        </div>
      </div></div></div>
    `;
    const repositionPopups = vi.fn();
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const controller = createReaderController({
      reader: {
        document,
        _internalReader: { _views: [{ _repositionPopups: repositionPopups }] }
      },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    try {
      await controller.start();
      const popup = queryElement(document, ".annotation-popup", HTMLElement);
      popup.getBoundingClientRect = () => ({
        x: 45,
        y: 90,
        left: 45,
        top: 90,
        right: 461,
        bottom: 550,
        width: 416,
        height: 460,
        toJSON: () => ({})
      });
      document.body.getBoundingClientRect = () => ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 500,
        bottom: 400,
        width: 500,
        height: 400,
        toJSON: () => ({})
      });
      const popupContent = queryElement(document, ".annotation-popup .content");
      popupContent.dispatchEvent(new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        button: 0
      }));
      const textarea = queryElement(document, ".annotation-popup [data-annotation-markdown-fast-editor='true'] textarea", HTMLTextAreaElement);
      textarea.value = "# First comment\n\n" + "long content ".repeat(80);
      textarea.dispatchEvent(new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Escape"
      }));

      expect(repositionPopups).not.toHaveBeenCalled();
      vi.runAllTimers();

      expect(document.querySelector(".annotation-popup [data-annotation-markdown-preview='true']"))
        .not.toBeNull();
      expect(repositionPopups).toHaveBeenCalledOnce();
      expect(popup.style.transform).toBe("translate(45px, 20px)");
    } finally {
      controller.stop();
      vi.useRealTimers();
    }
  });

  test("reuses one rendered result for sidebar and popup representations of an annotation", async () => {
    document.body.innerHTML = `
      <div data-annotation-id="ABC12345" class="annotation">
        <div class="comment"><div class="content">**same**</div></div>
      </div>
      <div class="annotation-popup">
        <div class="preview"><div class="comment"><div class="editor">
          <div id="ABC12345" class="content" contenteditable="true">**same**</div>
          <div class="renderer"></div>
        </div></div></div>
      </div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();

    expect(render).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll("[data-annotation-markdown-preview='true']")).toHaveLength(2);
    controller.stop();
  });

  test("renders reused popup DOM synchronously even when sidebar rendering is lazy", async () => {
    document.body.innerHTML = `
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="ABC12345" class="content" contenteditable="true">**old**</div>
          <div class="renderer"></div>
        </div>
      </div></div></div>
    `;
    const observe = vi.fn();
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver() {
      return { observe, disconnect: vi.fn() };
    });
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const adapter = createAnnotationSidebarAdapter({ document });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render },
      settings: createSettingsStub({
        isEnabled: () => true,
        getRenderStrategy: () => "lazy"
      }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver
    });

    await controller.start();

    const comment = queryElement(document, ".comment");
    const content = queryElement(comment, ".content");
    expect(render).toHaveBeenCalledWith("**old**");
    expect(observe).not.toHaveBeenCalledWith(comment);

    content.id = "DEF67890";
    content.textContent = "**new**";
    controller.renderNow();

    expect(render).toHaveBeenLastCalledWith("**new**");
    expect(comment.querySelector("[data-annotation-markdown-preview='true']")?.innerHTML)
      .toBe("<p>**new**</p>");
    controller.stop();
  });

  test("reveals popup Markdown and outline together after two stable layout frames", async () => {
    vi.useFakeTimers();
    const mutationCallbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      mutationCallbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn(), takeRecords: vi.fn(() => []) };
    });
    const frameCallbacks: FrameRequestCallback[] = [];
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const originalCancelAnimationFrame = window.cancelAnimationFrame;
    window.requestAnimationFrame = vi.fn((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    window.cancelAnimationFrame = vi.fn();
    document.body.innerHTML = `
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="ABC12345" class="content" contenteditable="true">**old**</div>
          <div class="renderer"></div>
        </div>
      </div></div></div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: () => `<h1>弹窗第一章</h1><p>内容</p><h2>弹窗细节</h2>` },
      settings: createSettingsStub({
        isEnabled: () => true,
        isOutlineEnabled: () => true,
        isOutlineExpanded: () => true
      }),
      MutationObserver: FakeMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    try {
      await controller.start();
      const popup = queryElement(document, ".annotation-popup", HTMLElement);
      const content = queryElement(popup, ".content");
      const preview = queryElement(popup, "[data-annotation-markdown-preview='true']");
      popup.getBoundingClientRect = () => (fixtureRect({
        left: 100, top: 90, right: 500, bottom: 390, width: 400, height: 300
      }));
      Object.defineProperty(preview, "clientHeight", { configurable: true, value: 200 });
      Object.defineProperty(preview, "scrollHeight", { configurable: true, value: 600 });
      preview.getBoundingClientRect = () => (fixtureRect({
        left: 110, top: 100, right: 490, bottom: 300, width: 380, height: 200
      }));
      expect(popup.getAttribute("data-annotation-markdown-popup-positioning")).toBe("true");
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
      expect(document.querySelector("[data-annotation-markdown-outline='true']")).toBeNull();
      expect(frameCallbacks).toHaveLength(0);

      popup.style.transform = "translate(200px, 120px)";
      mutationCallbacks[0]([{
        type: "attributes",
        attributeName: "style",
        target: popup,
        addedNodes: [],
        removedNodes: []
      }]);
      expect(popup.getAttribute("data-annotation-markdown-popup-positioning")).toBe("true");
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);

      vi.advanceTimersByTime(0);
      expect(frameCallbacks).toHaveLength(1);
      requireValue(frameCallbacks.shift())(0);
      expect(popup.getAttribute("data-annotation-markdown-popup-positioning")).toBe("true");
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
      expect(document.querySelector("[data-annotation-markdown-outline='true']")).toBeNull();
      expect(frameCallbacks).toHaveLength(1);
      requireValue(frameCallbacks.shift())(16);
      expect(popup.hasAttribute("data-annotation-markdown-popup-positioning")).toBe(false);
      expect(popup.getAttribute("data-annotation-markdown-popup-ready")).toBe("true");
      const popupOutline = queryElement(document, "[data-annotation-markdown-outline='true']", HTMLElement);
      expect(popupOutline).not.toBeNull();
      expect(popupOutline.hidden).toBe(false);
      expect(popupOutline.parentElement).toBe(document.body);
      expect(frameCallbacks).toHaveLength(0);

      // React can write an unchanged transform when reopening the same popup.
      // It must stay visible instead of blinking at the same coordinates.
      mutationCallbacks[0]([{
        type: "attributes",
        attributeName: "style",
        target: popup,
        addedNodes: [],
        removedNodes: []
      }]);
      expect(popup.hasAttribute("data-annotation-markdown-popup-positioning")).toBe(false);
      expect(popup.getAttribute("data-annotation-markdown-popup-ready")).toBe("true");
      expect(frameCallbacks).toHaveLength(0);

      // Once this popup instance is visible, late host position corrections
      // may move it but must never toggle it back to hidden. Structural or ID
      // changes below still begin a fresh hidden positioning lifecycle.
      for (const x of [201, 202, 203]) {
        popup.style.transform = `translate(${x}px, 120px)`;
        mutationCallbacks[0]([{
          type: "attributes",
          attributeName: "style",
          target: popup,
          addedNodes: [],
          removedNodes: []
        }]);
        expect(popup.hasAttribute("data-annotation-markdown-popup-positioning")).toBe(false);
        expect(popup.getAttribute("data-annotation-markdown-popup-ready")).toBe("true");
        expect(popupOutline.hidden).toBe(false);
        expect(frameCallbacks).toHaveLength(0);
      }

      // Host and editor child-list commits can continue after reveal. They
      // must never revoke READY and create a hide/reveal feedback loop.
      for (let index = 0; index < 3; index++) {
        const hostUpdate = document.createElement("div");
        hostUpdate.className = `host-popup-update-${index}`;
        queryElement(popup, ".comment").append(hostUpdate);
        mutationCallbacks[0]([{
          type: "childList",
          target: requireValue(popup.querySelector(".comment")),
          addedNodes: [hostUpdate],
          removedNodes: []
        }]);
        expect(popup.hasAttribute("data-annotation-markdown-popup-positioning")).toBe(false);
        expect(popup.getAttribute("data-annotation-markdown-popup-ready")).toBe("true");
        expect(popupOutline.hidden).toBe(false);
        expect(frameCallbacks).toHaveLength(0);
      }

      content.id = "DEF67890";
      mutationCallbacks[0]([{
        type: "attributes",
        attributeName: "id",
        target: content,
        addedNodes: [],
        removedNodes: []
      }]);
      expect(popup.getAttribute("data-annotation-markdown-popup-positioning")).toBe("true");
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);

      controller.stop();
      expect(popup.hasAttribute("data-annotation-markdown-popup-positioning")).toBe(false);
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
    } finally {
      controller.stop();
      window.requestAnimationFrame = originalRequestAnimationFrame;
      window.cancelAnimationFrame = originalCancelAnimationFrame;
      vi.useRealTimers();
    }
  });

  test("keeps a popup hidden across late transform writes until two quiet frames pass", async () => {
    vi.useFakeTimers();
    const mutationCallbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      mutationCallbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn(), takeRecords: vi.fn(() => []) };
    });
    const frameCallbacks: Map<number, FrameRequestCallback> = new Map();
    let nextFrameID = 1;
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const originalCancelAnimationFrame = window.cancelAnimationFrame;
    window.requestAnimationFrame = vi.fn((callback) => {
      const frameID = nextFrameID++;
      frameCallbacks.set(frameID, callback);
      return frameID;
    });
    window.cancelAnimationFrame = vi.fn((frameID) => frameCallbacks.delete(frameID));
    document.body.innerHTML = `
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="ABC12345" class="content" contenteditable="true">**old**</div>
          <div class="renderer"></div>
        </div>
      </div></div></div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    const runNextFrame = (time: number) => {
      const next = frameCallbacks.entries().next().value;
      expect(next).toBeDefined();
      const [frameID, callback] = requireValue(next);
      frameCallbacks.delete(frameID);
      callback(time);
    };

    try {
      await controller.start();
      const popup = queryElement(document, ".annotation-popup", HTMLElement);
      popup.style.transform = "translate(100px, 300px)";
      mutationCallbacks[0]([{
        type: "attributes",
        attributeName: "style",
        target: popup,
        addedNodes: [],
        removedNodes: []
      }]);

      vi.advanceTimersByTime(0);
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
      expect(frameCallbacks.size).toBe(1);

      // React commits a newer authoritative transform before the scheduled
      // reveal. The old frame must be cancelled rather than exposing a jump.
      popup.style.transform = "translate(700px, 120px)";
      mutationCallbacks[0]([{
        type: "attributes",
        attributeName: "style",
        target: popup,
        addedNodes: [],
        removedNodes: []
      }]);
      expect(frameCallbacks.size).toBe(1);
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);

      vi.advanceTimersByTime(0);
      runNextFrame(16);
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
      expect(frameCallbacks.size).toBe(1);

      // A correction can arrive after one apparently stable frame. Restart
      // the quiet-frame count instead of briefly revealing between writes.
      popup.style.transform = "translate(702px, 120px)";
      mutationCallbacks[0]([{
        type: "attributes",
        attributeName: "style",
        target: popup,
        addedNodes: [],
        removedNodes: []
      }]);
      expect(frameCallbacks.size).toBe(1);
      const pendingFrameIDs = [...frameCallbacks.keys()];
      const cancelledFrames = vi.mocked(window.cancelAnimationFrame).mock.calls.length;

      // React may write the same inline transform on every commit. Identical
      // writes must not cancel and restart the quiet-frame gate forever.
      mutationCallbacks[0]([{
        type: "attributes",
        attributeName: "style",
        target: popup,
        addedNodes: [],
        removedNodes: []
      }]);
      expect([...frameCallbacks.keys()]).toEqual(pendingFrameIDs);
      expect(window.cancelAnimationFrame).toHaveBeenCalledTimes(cancelledFrames);
      runNextFrame(32);
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
      expect(frameCallbacks.size).toBe(1);
      runNextFrame(48);
      expect(popup.getAttribute("data-annotation-markdown-popup-ready")).toBe("true");
    } finally {
      controller.stop();
      window.requestAnimationFrame = originalRequestAnimationFrame;
      window.cancelAnimationFrame = originalCancelAnimationFrame;
      vi.useRealTimers();
    }
  });

  test("keeps a rendered popup hidden until Zotero's deferred position is ready", async () => {
    vi.useFakeTimers();
    const frameCallbacks: FrameRequestCallback[] = [];
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const originalCancelAnimationFrame = window.cancelAnimationFrame;
    window.requestAnimationFrame = vi.fn((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    window.cancelAnimationFrame = vi.fn();
    document.body.innerHTML = `
      <div class="annotation-popup page-popup-top-center" style="transform: translate(100px, 300px)">
        <div class="preview"><div class="comment"><div class="editor">
          <div id="ABC12345" class="content" contenteditable="true">${"line\n".repeat(40)}</div>
          <div class="renderer"></div>
        </div></div></div>
      </div>
    `;
    const popup = queryElement(document, ".annotation-popup", HTMLElement);
    Object.defineProperties(popup, {
      offsetWidth: { configurable: true, get: () => 512 },
      offsetHeight: {
        configurable: true,
        get: () => popup.querySelector("[data-annotation-markdown-preview='true']") ? 300 : 100
      }
    });
    requireValue(popup.parentElement).getBoundingClientRect = () => (fixtureRect({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800
    }));
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    try {
      await controller.start();

      expect(popup.querySelector("[data-annotation-markdown-preview='true']")).not.toBeNull();
      expect(popup.style.transform).toBe("translate(100px, 300px)");
      expect(popup.getAttribute("data-annotation-markdown-popup-positioning")).toBe("true");
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);

      // Zotero's queued updatePopupPosition() now measures the final Markdown
      // dimensions and supplies the authoritative native transform.
      popup.style.transform = "translate(100px, 100px)";
      vi.advanceTimersByTime(0);
      expect(frameCallbacks).toHaveLength(1);
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
      requireValue(frameCallbacks.shift())(0);
      expect(popup.getAttribute("data-annotation-markdown-popup-positioning")).toBe("true");
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);
      expect(frameCallbacks).toHaveLength(1);
      requireValue(frameCallbacks.shift())(16);
      expect(popup.hasAttribute("data-annotation-markdown-popup-positioning")).toBe(false);
      expect(popup.getAttribute("data-annotation-markdown-popup-ready")).toBe("true");
    } finally {
      controller.stop();
      window.requestAnimationFrame = originalRequestAnimationFrame;
      window.cancelAnimationFrame = originalCancelAnimationFrame;
      vi.useRealTimers();
    }
  });

  test("reveals a popup after a bounded wait when Zotero's final position commit stalls", async () => {
    vi.useFakeTimers();
    const mutationCallbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      mutationCallbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn(), takeRecords: vi.fn(() => []) };
    });
    const frameCallbacks: Map<number, FrameRequestCallback> = new Map();
    let nextFrameID = 1;
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const originalCancelAnimationFrame = window.cancelAnimationFrame;
    window.requestAnimationFrame = vi.fn((callback) => {
      const frameID = nextFrameID++;
      frameCallbacks.set(frameID, callback);
      return frameID;
    });
    window.cancelAnimationFrame = vi.fn((frameID) => frameCallbacks.delete(frameID));
    document.body.innerHTML = `
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="ABC12345" class="content" contenteditable="true">**old**</div>
          <div class="renderer"></div>
        </div>
      </div></div></div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    try {
      await controller.start();
      const popup = queryElement(document, ".annotation-popup", HTMLElement);

      vi.advanceTimersByTime(0);
      expect(frameCallbacks.size).toBe(1);
      vi.advanceTimersByTime(749);
      expect(popup.hasAttribute("data-annotation-markdown-popup-ready")).toBe(false);

      vi.advanceTimersByTime(1);
      expect(popup.hasAttribute("data-annotation-markdown-popup-positioning")).toBe(false);
      expect(popup.getAttribute("data-annotation-markdown-popup-ready")).toBe("true");
      expect(frameCallbacks.size).toBe(0);

      // The late authoritative transform is allowed to move the visible popup,
      // but it must not start another hidden lifecycle.
      popup.style.transform = "translate(800px, 120px)";
      mutationCallbacks[0]([{
        type: "attributes",
        attributeName: "style",
        target: popup,
        addedNodes: [],
        removedNodes: []
      }]);
      expect(popup.getAttribute("data-annotation-markdown-popup-ready")).toBe("true");
      expect(frameCallbacks.size).toBe(0);
    } finally {
      controller.stop();
      window.requestAnimationFrame = originalRequestAnimationFrame;
      window.cancelAnimationFrame = originalCancelAnimationFrame;
      vi.useRealTimers();
    }
  });

  test("saves a fast popup draft once and keeps observing when Zotero removes it without focusout", async () => {
    vi.useFakeTimers();
    const callbacks: Array<(FixtureMutationCallback)> = [];
    const observers: ObserverSpies[] = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      callbacks.push(callback);
      const observer = { observe: vi.fn(), disconnect: vi.fn(), takeRecords: vi.fn(() => []) };
      observers.push(observer);
      return observer;
    });
    document.body.innerHTML = `
      <div id="root">
        <div class="annotation-popup"><div class="preview"><div class="comment">
          <div class="editor">
            <div id="ABC12345" class="content" contenteditable="true" tabindex="-1">**old**</div>
            <div class="renderer"></div>
          </div>
        </div></div></div>
      </div>
    `;
    const commitComment = vi.fn(() => true);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({
        document,
        isFastEditorEnabled: () => true,
        commitComment
      }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();
    const oldPopup = queryElement(document, ".annotation-popup");
    queryElement(oldPopup, "[data-annotation-markdown-preview='true']")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    vi.runAllTimers();
    const textarea = queryElement(oldPopup, "[data-annotation-markdown-fast-editor='true'] textarea", HTMLTextAreaElement);
    expect(document.activeElement).toBe(textarea);
    expect(observers[0].disconnect).not.toHaveBeenCalled();
    textarea.value = "**saved before popup removal**";

    oldPopup.remove();
    await Promise.resolve();
    await Promise.resolve();
    expect(commitComment).toHaveBeenCalledOnce();
    expect(commitComment).toHaveBeenCalledWith(
      "ABC12345",
      "**saved before popup removal**"
    );

    const added = document.createElement("div");
    added.className = "annotation-popup";
    added.innerHTML = `<div class="preview"><div class="comment"><div class="editor">
      <div id="DEF67890" class="content" contenteditable="true">**next**</div>
      <div class="renderer"></div>
    </div></div></div>`;
    queryElement(document, "#root").append(added);
    callbacks[0]([{
      type: "childList",
      target: requireValue(document.querySelector("#root")),
      addedNodes: [added],
      removedNodes: [oldPopup]
    }]);

    expect(added.querySelector("[data-annotation-markdown-preview='true']")?.innerHTML)
      .toBe("<p>**next**</p>");
    controller.stop();
    expect(commitComment).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  test("opens the fast editor from Zotero's empty add-comment control and saves on blur", async () => {
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="false"></div>
            <div class="renderer">Add comment</div>
          </div>
        </div>
      </div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();

    const sourceShell = queryElement(document, ".expandable-editor", HTMLElement);
    expect(render).not.toHaveBeenCalled();
    expect(sourceShell.hidden).toBe(false);
    expect(sourceShell.style.display).toBe("");
    expect(document.querySelector(".renderer")?.textContent).toBe("Add comment");
    expect(document.querySelector(".annotation-markdown-rendered")).toBeNull();

    const hostClick = vi.fn();
    queryElement(document, ".annotation").addEventListener("click", hostClick);
    const event = new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0
    });
    queryElement(document, ".renderer").dispatchEvent(event);
    const textarea = queryElement(document, "[data-annotation-markdown-fast-editor='true'] textarea", HTMLTextAreaElement);
    expect(event.defaultPrevented).toBe(true);
    expect(textarea).not.toBeNull();
    queryElement(document, ".renderer").dispatchEvent(new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0
    }));
    expect(hostClick).not.toHaveBeenCalled();
    textarea.value = "new comment";
    textarea.focus();
    queryElement(document, "#outside", HTMLElement).focus();

    expect(commitComment).toHaveBeenCalledWith("a1", "new comment");
    controller.stop();
  });

  test("keeps the fast editor open for its native context menu and paste", async () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="false">old comment</div>
          </div>
        </div>
      </div>
    `;
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPlainTextPasteEnabled: () => true
      }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    await controller.start();
    queryElement(document, ".annotation-markdown-rendered").dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 })
    );
    const textarea = queryElement(document, "textarea", HTMLTextAreaElement);
    textarea.value = "new comment";
    textarea.focus();
    const hostContextMenu = vi.fn();
    let hostRecognizedTextEditor = false;
    queryElement(document, ".annotation").addEventListener("contextmenu", (event: Event) => {
      hostContextMenu();
      const editorNode = requireElement(requireValue(event.target), HTMLElement).closest('div[contenteditable="true"]');
      hostRecognizedTextEditor = Boolean(
        editorNode && document.activeElement === editorNode
      );
    });

    const contextMenu = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      button: 2
    });
    const rightPointerDown = new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 2
    });
    textarea.dispatchEvent(rightPointerDown);
    window.dispatchEvent(new Event("blur"));
    expect(document.querySelector("textarea")).toBe(textarea);

    textarea.dispatchEvent(contextMenu);
    const paste = createPasteEvent(" pasted");
    textarea.dispatchEvent(paste);

    expect(contextMenu.defaultPrevented).toBe(false);
    expect(hostContextMenu).toHaveBeenCalledTimes(1);
    expect(hostRecognizedTextEditor).toBe(true);
    expect(document.activeElement).toBe(textarea);
    expect(paste.defaultPrevented).toBe(false);
    expect(document.querySelector("textarea")).toBe(textarea);
    expect(commitComment).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("blur"));
    expect(commitComment).toHaveBeenCalledWith("a1", "new comment");
    expect(document.querySelector("textarea")).toBeNull();
    controller.stop();
  });

  test("keeps the fast editor open when the annotation sidebar scrollbar is used", async () => {
    document.body.innerHTML = `
      <div id="annotations-view" tabindex="-1" style="overflow-y: auto">
        <div data-annotation-id="a1" class="annotation selected">
          <div class="comment">
            <div class="expandable-editor">
              <div class="content" contenteditable="false">old comment</div>
            </div>
          </div>
        </div>
      </div>
      <button id="outside">outside</button>
    `;
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    await controller.start();
    queryElement(document, ".annotation-markdown-rendered").dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 })
    );
    const textarea = queryElement(document, "textarea", HTMLTextAreaElement);
    await vi.waitFor(() => expect(document.activeElement).toBe(textarea));
    textarea.value = "new comment";
    textarea.focus();

    const sidebar = queryElement(document, "#annotations-view", HTMLElement);
    Object.defineProperties(sidebar, {
      // Gecko can render the native scrollbar as an overlay, so it occupies
      // no measured layout width even though its visible thumb is clickable.
      clientWidth: { configurable: true, value: 217 },
      offsetWidth: { configurable: true, value: 217 },
      clientHeight: { configurable: true, value: 300 },
      offsetHeight: { configurable: true, value: 300 },
      scrollHeight: { configurable: true, value: 1_000 },
      scrollWidth: { configurable: true, value: 217 }
    });
    sidebar.getBoundingClientRect = () => ({
      bottom: 300,
      height: 300,
      left: 0,
      right: 217,
      top: 0,
      width: 217,
      x: 0,
      y: 0,
      toJSON: () => ({})
    });

    queryElement(document, ".annotation").dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0,
      clientX: 210,
      clientY: 100
    }));
    window.dispatchEvent(new Event("blur"));
    sidebar.focus();
    sidebar.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));

    expect(document.querySelector("textarea")).toBe(textarea);
    expect(commitComment).not.toHaveBeenCalled();
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(document.activeElement).toBe(sidebar);

    queryElement(document, "#outside").dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0
    }));
    expect(commitComment).toHaveBeenCalledWith("a1", "new comment");
    controller.stop();
  });

  test("commits an empty-origin draft on outside pointerdown before Zotero removes its DOM", async () => {
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="false" placeholder="Add comment"></div>
            <div class="renderer"></div>
          </div>
        </div>
      </div>
    `;
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: vi.fn() },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    await controller.start();
    queryElement(document, ".renderer").dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0
    }));
    const textarea = queryElement(document, "textarea", HTMLTextAreaElement);
    textarea.value = "save before removal";
    textarea.focus();
    const comment = queryElement(document, ".comment");
    window.addEventListener("pointerdown", () => comment.remove(), {
      capture: true,
      once: true
    });

    queryElement(document, "#outside").dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0
    }));

    expect(commitComment).toHaveBeenCalledWith("a1", "save before removal");
    controller.stop();
  });

  test("commits an empty-origin draft when Zotero removes the focused editor without blur", async () => {
    document.body.innerHTML = `
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="false" placeholder="Add comment"></div>
            <div class="renderer"></div>
          </div>
        </div>
      </div>
    `;
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: vi.fn() },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    await controller.start();
    queryElement(document, ".renderer").dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0
    }));
    const textarea = queryElement(document, "textarea", HTMLTextAreaElement);
    textarea.value = "save detached draft";
    textarea.focus();

    queryElement(document, ".comment").remove();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(commitComment).toHaveBeenCalledWith("a1", "save detached draft");
    controller.stop();
  });

  test("renders the current comment after Zotero replaces a newly saved empty comment", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="false" placeholder="Add comment"></div>
            <div class="renderer"></div>
          </div>
        </div>
      </div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const commitComment = vi.fn((_annotationID, source: string) => {
      queryElement(document, ".comment").replaceWith(
        Object.assign(document.createElement("div"), {
          className: "comment",
          innerHTML: `<div class="expandable-editor"><div class="content">${source}</div></div>`
        })
      );
      return true;
    });
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    await controller.start();
    queryElement(document, ".renderer").dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0
    }));
    const textarea = queryElement(document, "textarea", HTMLTextAreaElement);
    textarea.value = "**first save**";
    textarea.focus();

    queryElement(document, "#outside", HTMLElement).focus();
    vi.runAllTimers();

    const currentComment = queryElement(document, ".comment");
    expect(commitComment).toHaveBeenCalledWith("a1", "**first save**");
    expect(render).toHaveBeenCalledWith("**first save**");
    expect(currentComment.querySelector("[data-annotation-markdown-preview='true']")?.innerHTML)
      .toBe("<p>**first save**</p>");
    controller.stop();
    vi.useRealTimers();
  });

  test("replaces a newly focused native comment editor before the user starts typing", async () => {
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const callbacks: Array<(FrameRequestCallback)> = [];
    window.requestAnimationFrame = (callback) => {
      callbacks.push(callback);
      return callbacks.length;
    };
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor expanded">
            <div class="editor-view"><div class="editor">
              <div class="content" contenteditable="true" placeholder="Add comment"></div>
              <div class="renderer"></div>
            </div></div>
          </div>
        </div>
      </div>
    `;
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: vi.fn() },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });
    await controller.start();

    const originalComment = queryElement(document, ".comment");
    queryElement(document, ".content", HTMLElement).focus();
    expect(document.querySelector("[data-annotation-markdown-fast-editor='true']"))
      .toBeNull();

    originalComment.replaceWith(Object.assign(document.createElement("div"), {
      className: "comment",
      innerHTML: `
        <div class="expandable-editor expanded">
          <div class="editor-view"><div class="editor">
            <div class="content" contenteditable="true" placeholder="Add comment"></div>
            <div class="renderer"></div>
          </div></div>
        </div>
      `
    }));
    requireValue(callbacks.shift())(0);

    expect(document.querySelector("[data-annotation-markdown-fast-editor='true'] textarea"))
      .not.toBeNull();
    expect(queryElement(document, ".comment").classList)
      .toContain("annotation-markdown-fast-editing");
    const textarea = queryElement(document, "textarea", HTMLTextAreaElement);
    textarea.value = "saved after native refresh";
    textarea.focus();
    queryElement(document, "#outside", HTMLElement).focus();
    expect(commitComment).toHaveBeenCalledWith("a1", "saved after native refresh");
    controller.stop();
    window.requestAnimationFrame = originalRequestAnimationFrame;
  });

  test("waits for Zotero reader readiness before the first render pass", async () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**bold**</div></div>`;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    let resolveReady: (((value: void | PromiseLike<void>) => void)) | undefined;
    const controller = createReaderController({
      reader: {
        document,
        _waitForReader: () => new Promise((resolve) => { resolveReady = resolve; })
      },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: undefined
    });

    const startPromise = controller.start();
    expect(render).not.toHaveBeenCalled();
    requireValue(resolveReady)();
    await startPromise;

    expect(render).toHaveBeenCalledWith("**bold**");
    controller.stop();
  });

  test("defers initial comment rendering until annotations enter the viewport", async () => {
    const observed: Array<Element> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    let visibilityOptions: ((IntersectionObserverInit | undefined)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback, options) {
      visibilityCallback = callback;
      visibilityOptions = options;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = `
      <div data-annotation-id="a1"><div class="comment">**first**</div></div>
      <div data-annotation-id="a2"><div class="comment">**second**</div></div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver
    });

    await controller.start();

    expect(render).not.toHaveBeenCalled();
    expect(observed).toEqual(Array.from(document.querySelectorAll(".comment")));
    expect(requireValue(visibilityOptions).rootMargin).toBe(`${Math.max(1200, window.innerHeight * 2)}px 0px`);

    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: true }]);

    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith("**first**");
    expect(observed[0].querySelector(".annotation-markdown-rendered")?.innerHTML).toBe("<p>**first**</p>");
    expect(observed[1].querySelector(".annotation-markdown-rendered")).toBeNull();

    controller.stop();
  });

  test("keeps rendered DOM mounted outside the lazy window while the budget allows", async () => {
    const observed: Array<Element> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**first**</div></div>`;
    const render = vi.fn((source: string) => `<p><strong>${source}</strong></p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver
    });

    await controller.start();
    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: true }]);
    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: false }]);

    expect(document.querySelector("[data-annotation-markdown-placeholder='true']")).toBeNull();
    expect(document.querySelector(".annotation-markdown-rendered strong")?.textContent).toBe("**first**");

    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: true }]);

    expect(render).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".annotation-markdown-rendered strong")?.textContent).toBe("**first**");
    controller.stop();
  });

  test("releases the least-recently offscreen DOM only after the estimated byte budget is exceeded", async () => {
    const observed: Array<Element> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = Array.from({ length: 3 }, (_, index) =>
      `<div data-annotation-id="a${index}"><div class="comment">comment ${index}</div></div>`
    ).join("");
    const render = vi.fn((source: string) => `<p>${source.padEnd(20, "x")}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      offscreenRenderMaxBytes: 500
    });

    await controller.start();
    requireValue(visibilityCallback)(observed.map((target: Element) => ({ target, isIntersecting: true })));
    requireValue(visibilityCallback)(observed.map((target: Element) => ({ target, isIntersecting: false })));

    expect(observed[0].querySelector("[data-annotation-markdown-placeholder='true']")).not.toBeNull();
    expect(observed[1].querySelector("[data-annotation-markdown-placeholder='true']")).not.toBeNull();
    expect(observed[2].querySelector("[data-annotation-markdown-placeholder='true']")).toBeNull();

    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: true }]);

    expect(render).toHaveBeenCalledTimes(3);
    expect(observed[0].querySelector(".annotation-markdown-rendered")?.innerHTML)
      .toBe("<p>comment 0xxxxxxxxxxx</p>");
    controller.stop();
  });

  test("renders at most one visible annotation per idle task", async () => {
    const observed: Array<Element> = [];
    // Exercise the host boundary that may invoke an idle callback without a deadline.
    const idleCallbacks: Array<((deadline?: { timeRemaining(): number; didTimeout?: boolean }) => void)> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = `
      <div data-annotation-id="a1"><div class="comment">**first**</div></div>
      <div data-annotation-id="a2"><div class="comment">**second**</div></div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      requestIdleCallback: (callback) => {
        idleCallbacks.push(callback as (deadline?: {timeRemaining(): number; didTimeout?: boolean}) => void);
        return idleCallbacks.length;
      }
    });

    await controller.start();
    requireValue(visibilityCallback)(observed.map((target: Element) => ({ target, isIntersecting: true })));

    expect(render).not.toHaveBeenCalled();
    expect(idleCallbacks).toHaveLength(1);

    idleCallbacks[0]();
    expect(render).toHaveBeenCalledTimes(1);
    expect(idleCallbacks).toHaveLength(2);

    idleCallbacks[1]();
    expect(render).toHaveBeenCalledTimes(2);
    controller.stop();
  });

  test("renders up to four cheap annotations while idle time remains", async () => {
    const observed: Array<Element> = [];
    const idleCallbacks: Array<((deadline?: { timeRemaining(): number; didTimeout?: boolean }) => void)> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = Array.from({ length: 5 }, (_, index) =>
      `<div data-annotation-id="a${index}"><div class="comment">comment ${index}</div></div>`
    ).join("");
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      requestIdleCallback: (callback) => {
        idleCallbacks.push(callback as (deadline?: {timeRemaining(): number; didTimeout?: boolean}) => void);
        return idleCallbacks.length;
      }
    });

    await controller.start();
    requireValue(visibilityCallback)(observed.map((target: Element) => ({ target, isIntersecting: true })));
    idleCallbacks[0]({ timeRemaining: () => 20, didTimeout: false });

    expect(render).toHaveBeenCalledTimes(4);
    expect(idleCallbacks).toHaveLength(2);

    idleCallbacks[1]({ timeRemaining: () => 20, didTimeout: false });
    expect(render).toHaveBeenCalledTimes(5);
    controller.stop();
  });

  test.each(["eager", "auto"] as const)("%s strategy queues a short annotation set before visibility callbacks", async (renderStrategy) => {
    const idleCallbacks: Array<((deadline?: { timeRemaining(): number; didTimeout?: boolean }) => void)> = [];
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver() {
      return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
    });
    document.body.innerHTML = `
      <div data-annotation-id="a1"><div class="comment">first</div></div>
      <div data-annotation-id="a2"><div class="comment">second</div></div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({
        isEnabled: () => true,
        getRenderStrategy: () => renderStrategy
      }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      requestIdleCallback: (callback) => {
        idleCallbacks.push(callback as (deadline?: {timeRemaining(): number; didTimeout?: boolean}) => void);
        return idleCallbacks.length;
      }
    });

    await controller.start();
    expect(idleCallbacks).toHaveLength(1);
    idleCallbacks[0]({ timeRemaining: () => 20, didTimeout: false });

    expect(render).toHaveBeenCalledTimes(2);
    controller.stop();
  });

  test("automatic strategy keeps large annotation sets viewport-lazy", async () => {
    const observed: Array<Element> = [];
    const idleCallbacks: Array<((deadline?: { timeRemaining(): number; didTimeout?: boolean }) => void)> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = Array.from({ length: 31 }, (_, index) =>
      `<div data-annotation-id="a${index}"><div class="comment">comment ${index}</div></div>`
    ).join("");
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({
        isEnabled: () => true,
        getRenderStrategy: () => "auto"
      }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      requestIdleCallback: (callback) => {
        idleCallbacks.push(callback as (deadline?: {timeRemaining(): number; didTimeout?: boolean}) => void);
        return idleCallbacks.length;
      }
    });

    await controller.start();
    expect(idleCallbacks).toHaveLength(0);

    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: true }]);
    expect(idleCallbacks).toHaveLength(1);
    controller.stop();
  });

  test("renders the selected annotation before surrounding visible annotations", async () => {
    const observed: Array<Element> = [];
    const idleCallbacks: Array<((deadline?: { timeRemaining(): number; didTimeout?: boolean }) => void)> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = `
      <div data-annotation-id="a1"><div class="comment">first</div></div>
      <div data-annotation-id="a2" class="annotation selected"><div class="comment">selected</div></div>
      <div data-annotation-id="a3"><div class="comment">third</div></div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      requestIdleCallback: (callback) => {
        idleCallbacks.push(callback as (deadline?: {timeRemaining(): number; didTimeout?: boolean}) => void);
        return idleCallbacks.length;
      }
    });

    await controller.start();
    requireValue(visibilityCallback)(observed.map((target: Element) => ({ target, isIntersecting: true })));
    idleCallbacks[0]();

    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith("selected");
    controller.stop();
  });

  test("bounds lazy rendered HTML cache by total string payload while keeping recent entries", async () => {
    const observed: Array<Element> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = Array.from({ length: 3 }, (_, index) =>
      `<div data-annotation-id="a${index}"><div class="comment">comment ${index}</div></div>`
    ).join("");
    const render = vi.fn((source: string) => `<p>${source.padEnd(20, "x")}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      renderCacheMaxBytes: 500,
      offscreenRenderMaxBytes: 0
    });

    await controller.start();
    requireValue(visibilityCallback)(observed.map((target: Element) => ({ target, isIntersecting: true })));
    requireValue(visibilityCallback)(observed.map((target: Element) => ({ target, isIntersecting: false })));
    requireValue(visibilityCallback)([{ target: observed[2], isIntersecting: true }]);
    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: true }]);

    expect(render).toHaveBeenCalledTimes(4);
    controller.stop();
  });

  test("does not replace a selected outer annotation preview with a plain-text placeholder", async () => {
    const observed: Array<Element> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = `
      <div class="annotation selected">
        <div data-annotation-id="a1"><div class="comment">https://example.com</div></div>
      </div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: () => '<p><a href="https://example.com">https://example.com</a></p>' },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      offscreenRenderMaxBytes: 0
    });

    await controller.start();
    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: true }]);
    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: false }]);

    const preview = document.querySelector("[data-annotation-markdown-preview='true']");
    expect(preview?.querySelector("a")?.href).toBe("https://example.com/");
    expect(preview?.hasAttribute("data-annotation-markdown-placeholder")).toBe(false);
    controller.stop();
  });

  test("logs cumulative lazy render timing percentiles when diagnostics are enabled", async () => {
    const observed: Array<Element> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    const now = vi.fn(() => 0);
    const log = vi.fn();
    document.body.innerHTML = `
      <div data-annotation-id="a1"><div class="comment">**first**</div></div>
      <div data-annotation-id="a2"><div class="comment">**second**</div></div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPerformanceDiagnosticsEnabled: () => true
      }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      logger: { log },
      now
    });

    await controller.start();
    log.mockClear();
    now.mockClear();
    const timingValues = [
      0, 1, 5, 5, 7, 8,
      10, 11, 21, 21, 25, 30
    ];
    now.mockImplementation(() => requireValue(timingValues.shift()));
    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: true }]);
    requireValue(visibilityCallback)([{ target: observed[1], isIntersecting: true }]);

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("[annotation-markdown] perf lazyRender")
    );
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining("batchNodes=1 totalNodes=2"));
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining("markdownMs=14.0 domMs=6.0"));
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining("p50Ms=8.0 p95Ms=20.0 maxMs=20.0"));
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining("slowNodes=1 sourceChars=19"));
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining("mountedPreviews=2 placeholders=0 cacheEntries=2"));
    controller.stop();
  });

  test("does not collect lazy render timings when diagnostics are disabled", async () => {
    const observed: Array<Element> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    const now = vi.fn();
    const log = vi.fn();
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**first**</div></div>`;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver,
      logger: { log },
      now
    });

    await controller.start();
    requireValue(visibilityCallback)([{ target: observed[0], isIntersecting: true }]);

    expect(now).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    controller.stop();
  });

  test("observes all comments for lazy rendering when lightweight mode is enabled", async () => {
    const observed: Array<Element> = [];
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver() {
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected"><div class="comment">**first**</div></div>
      <div data-annotation-id="a2" class="annotation"><div class="comment">**second**</div></div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({
        isEnabled: () => true,
        isLightweightModeEnabled: () => true
      }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: FakeIntersectionObserver
    });

    await controller.start();

    expect(observed).toEqual(Array.from(document.querySelectorAll(".comment")));

    controller.stop();
  });

  test("defers added sidebar annotation scans until host mounting is quiet", async () => {
    vi.useFakeTimers();
    const callbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      callbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    document.body.innerHTML = `<div id="root"><div class="annotations"></div></div>`;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    await controller.start();
    const added = document.createElement("div");
    added.className = "annotation";
    added.dataset.annotationId = "a1";
    added.innerHTML = `<div class="comment">**new**</div>`;
    queryElement(document, ".annotations").append(added);
    callbacks[0]([{ type: "childList", addedNodes: [added], removedNodes: [], target: requireValue(document.querySelector(".annotations")) }]);

    expect(render).not.toHaveBeenCalled();
    vi.advanceTimersByTime(79);
    expect(render).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(render).toHaveBeenCalledExactlyOnceWith("**new**");

    controller.stop();
    vi.useRealTimers();
  });

  test("coalesces bulk annotation additions into one sidebar scan", async () => {
    vi.useFakeTimers();
    const callbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      callbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    document.body.innerHTML = `
      <div id="root" class="annotations">
        <div data-annotation-id="a1"><div class="comment">**old**</div></div>
      </div>
    `;
    const baseAdapter = createAnnotationSidebarAdapter({ document });
    const adapter = {
      ...baseAdapter,
      findCommentNodes: vi.fn((root) => baseAdapter.findCommentNodes(root))
    };
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    await controller.start();
    adapter.findCommentNodes.mockClear();
    render.mockClear();

    const first = document.createElement("div");
    first.className = "annotation";
    first.dataset.annotationId = "a2";
    first.innerHTML = `<div class="comment">**new one**</div>`;
    const second = document.createElement("div");
    second.className = "annotation";
    second.dataset.annotationId = "a3";
    second.innerHTML = `<div class="comment">**new two**</div>`;
    queryElement(document, "#root").append(first, second);
    callbacks[0]([{ type: "childList", addedNodes: [first], removedNodes: [], target: requireValue(document.querySelector("#root")) }]);
    callbacks[0]([{ type: "childList", addedNodes: [second], removedNodes: [], target: requireValue(document.querySelector("#root")) }]);

    expect(adapter.findCommentNodes).not.toHaveBeenCalled();
    vi.advanceTimersByTime(80);

    expect(adapter.findCommentNodes).toHaveBeenCalledTimes(1);
    expect(adapter.findCommentNodes).toHaveBeenCalledWith(document.querySelector("#root"));
    expect(render).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledWith("**new one**");
    expect(render).toHaveBeenCalledWith("**new two**");

    controller.stop();
    vi.useRealTimers();
  });

  test("ignores unrelated reader mutations while scrolling PDF pages", async () => {
    vi.useFakeTimers();
    const callbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      callbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    document.body.innerHTML = `
      <div id="root">
        <div data-annotation-id="a1"><div class="comment">$a^2$</div></div>
        <div class="pdf-pages"></div>
      </div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    await controller.start();
    const page = document.createElement("div");
    page.className = "page";
    queryElement(document, ".pdf-pages").append(page);
    callbacks[0]([{ type: "childList", addedNodes: [page], target: requireValue(document.querySelector(".pdf-pages")) }]);
    vi.runAllTimers();

    expect(render).toHaveBeenCalledTimes(1);

    controller.stop();
    vi.useRealTimers();
  });

  test("does not schedule safety scans for character changes inside a focused annotation editor", async () => {
    vi.useFakeTimers();
    const callbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      callbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    document.body.innerHTML = `
      <div id="root">
        <div data-annotation-id="a1" class="annotation selected">
          <div class="comment annotation-markdown-editing">
            <div class="content" tabindex="0">**editing**</div>
          </div>
        </div>
      </div>
    `;
    const baseAdapter = createAnnotationSidebarAdapter({ document });
    const adapter = {
      ...baseAdapter,
      findCommentNodes: vi.fn((root) => baseAdapter.findCommentNodes(root))
    };
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    await controller.start();
    const comment = queryElement(document, ".comment");
    const content = queryElement(document, ".content", HTMLElement);
    comment.classList.add("annotation-markdown-editing");
    content.hidden = false;
    content.style.display = "";
    content.focus();
    adapter.findCommentNodes.mockClear();
    requireValue(content.firstChild).nodeValue = "**editing more**";
    callbacks[0]([{ type: "characterData", target: requireValue(content.firstChild), addedNodes: [], removedNodes: [] }]);
    vi.runAllTimers();

    expect(adapter.findCommentNodes).not.toHaveBeenCalled();

    controller.stop();
    vi.useRealTimers();
  });

  test("does not observe character data changes inside reader comments", async () => {
    document.body.innerHTML = `<div></div>`;
    const observe = vi.fn();
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver() {
      return { observe, disconnect: vi.fn() };
    });
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    await controller.start();

    expect(observe).toHaveBeenCalledWith(document.body, {
      childList: true,
      subtree: true,
      characterData: false,
      attributes: true,
      attributeFilter: ["id", "style"]
    });

    controller.stop();
  });

  test("ignores child mutations inside a focused annotation editor before scanning added nodes", async () => {
    vi.useFakeTimers();
    const callbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      callbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment annotation-markdown-editing">
          <div class="content" tabindex="0">editing</div>
        </div>
      </div>
    `;
    const baseAdapter = createAnnotationSidebarAdapter({ document });
    const adapter = {
      ...baseAdapter,
      findCommentNodes: vi.fn((root) => baseAdapter.findCommentNodes(root))
    };
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    await controller.start();
    const content = queryElement(document, ".content", HTMLElement);
    content.focus();
    adapter.findCommentNodes.mockClear();
    const added = document.createElement("span");
    added.innerHTML = `<span class="comment">editor chrome</span>`;
    content.append(added);
    callbacks[0]([{ type: "childList", target: content, addedNodes: [added], removedNodes: [] }]);
    vi.runAllTimers();

    expect(adapter.findCommentNodes).not.toHaveBeenCalled();

    controller.stop();
    vi.useRealTimers();
  });

  test("pauses all mutation rendering while an annotation editor has focus", async () => {
    const callbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      callbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    document.body.innerHTML = `
      <div id="root">
        <div data-annotation-id="a1" class="annotation selected">
          <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
        </div>
      </div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    await controller.start();
    render.mockClear();
    queryElement(document, ".content", HTMLElement).focus();

    const added = document.createElement("div");
    added.innerHTML = `<div data-annotation-id="a2"><div class="comment">**new**</div></div>`;
    queryElement(document, "#root").append(added);
    callbacks[0]([{ type: "childList", target: requireValue(document.querySelector("#root")), addedNodes: [added], removedNodes: [] }]);

    expect(render).not.toHaveBeenCalled();

    controller.stop();
  });

  test("disconnects mutation observation while an annotation editor has focus", async () => {
    vi.useFakeTimers();
    const observerInstances: ObserverSpies[] = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver() {
      const instance = {
        observe: vi.fn(),
        disconnect: vi.fn()
      };
      observerInstances.push(instance);
      return instance;
    });
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
      </div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    await controller.start();
    expect(observerInstances[0].observe).toHaveBeenCalledTimes(1);

    queryElement(document, ".content", HTMLElement).focus();
    expect(observerInstances[0].disconnect).toHaveBeenCalledTimes(1);

    queryElement(document, "#outside", HTMLElement).focus();
    vi.runAllTimers();

    const editRemovalObserver = observerInstances[2];
    expect(observerInstances).toHaveLength(4);
    // The outline observer remains mounted while the render observer pauses;
    // the final instance is the newly registered render observer.
    expect(observerInstances[1].disconnect).not.toHaveBeenCalled();
    expect(editRemovalObserver.disconnect).toHaveBeenCalledTimes(1);
    expect(observerInstances[3].observe).toHaveBeenCalledTimes(1);

    controller.stop();
    vi.useRealTimers();
  });

  test("resumes rendering when the focused native sidebar row is removed without focusout", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <div class="annotations">
        <div data-sidebar-annotation-id="a1" class="annotation selected">
          <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
        </div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });
    const controller = createReaderController({
      reader: { document }, adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: window.MutationObserver
    });
    try {
      await controller.start();
      const content = queryElement(document, ".content", HTMLElement);
      const focusout = vi.fn();
      content.addEventListener("focusout", focusout);
      content.focus();
      queryElement(document, ".annotations").innerHTML = `
        <div data-sidebar-annotation-id="a2" class="annotation">
          <div class="comment"><div class="content">**new**</div></div>
        </div>
      `;
      await Promise.resolve();
      await vi.runAllTimersAsync();

      expect(focusout).not.toHaveBeenCalled();
      expect(adapter.isRendered(queryElement(document, ".comment", HTMLElement))).toBe(true);
    } finally {
      controller.stop();
      vi.useRealTimers();
    }
  });

  test("restores the active rendered comment to native DOM while editing", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: undefined
    });

    await controller.start();
    const comment = queryElement(document, ".comment", HTMLElement);
    const content = queryElement(document, ".content", HTMLElement);
    expect(adapter.isRendered(comment)).toBe(true);
    expect(comment.querySelector("[data-annotation-markdown-preview='true']")).not.toBeNull();

    content.focus();

    expect(adapter.isRendered(comment)).toBe(false);
    expect(comment.hasAttribute("data-annotation-markdown-source")).toBe(false);
    expect(comment.querySelector("[data-annotation-markdown-preview='true']")).toBeNull();
    expect(content.hidden).toBe(false);

    content.textContent = "**changed**";
    queryElement(document, "#outside", HTMLElement).focus();
    vi.runAllTimers();

    expect(render).toHaveBeenLastCalledWith("**changed**");
    expect(adapter.isRendered(comment)).toBe(true);

    controller.stop();
    vi.useRealTimers();
  });

  test("keeps other rendered previews mounted while editing and after blur", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
      </div>
      <div data-annotation-id="a2" class="annotation">
        <div class="comment">other $x$</div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p><span class="katex">${source}</span></p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();
    const editingContent = queryElement(document, "[data-annotation-id='a1'] .content", HTMLElement);
    const otherComment = queryElement(document, "[data-annotation-id='a2'] .comment");
    const otherPreview = queryElement(otherComment, "[data-annotation-markdown-preview='true']");
    const otherMath = otherPreview.querySelector(".katex");

    editingContent.focus();

    expect(otherPreview.isConnected).toBe(true);
    expect(otherComment.querySelector("[data-annotation-markdown-preview='true']")).toBe(otherPreview);
    expect(otherComment.querySelector("[data-annotation-markdown-placeholder='true']")).toBeNull();

    queryElement(document, "#outside", HTMLElement).focus();
    vi.runAllTimers();

    expect(otherComment.querySelector("[data-annotation-markdown-preview='true']")).toBe(otherPreview);
    expect(otherPreview.querySelector(".katex")).toBe(otherMath);
    controller.stop();
    vi.useRealTimers();
  });

  test("keeps the native editor dormant while a fast editor types and rerenders after one save", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="true">**old**</div>
          </div>
        </div>
      </div>
    `;
    const commitComment = vi.fn(() => true);
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();
    const comment = queryElement(document, ".comment");
    const content = document.querySelector(".content");
    const preview = queryElement(comment, "[data-annotation-markdown-preview='true']");
    preview.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    vi.runAllTimers();

    const editor = queryElement(comment, "[data-annotation-markdown-fast-editor='true']", HTMLElement);
    const textarea = queryElement(editor, "textarea", HTMLTextAreaElement);
    expect(document.activeElement).toBe(textarea);
    expect(queryElement(document, ".expandable-editor", HTMLElement).hidden).toBe(true);
    expect(preview.isConnected).toBe(true);
    textarea.value = "**new**";
    expect(commitComment).not.toHaveBeenCalled();

    queryElement(document, "#outside", HTMLElement).focus();
    vi.runAllTimers();

    expect(commitComment).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenLastCalledWith("**new**");
    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
    expect(comment.querySelector("[data-annotation-markdown-preview='true']")?.innerHTML).toBe("<p>**new**</p>");

    controller.stop();
    vi.useRealTimers();
  });

  test("removes rendered previews and restores native source when the controller stops during editing", async () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" tabindex="0">editing</div></div>
      </div>
      <div data-annotation-id="a2" class="annotation"><div class="comment">other</div></div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();
    const otherComment = queryElement(document, "[data-annotation-id='a2'] .comment");
    const otherPreview = queryElement(otherComment, "[data-annotation-markdown-preview='true']");
    const otherSource = queryElement(otherComment, "[data-annotation-markdown-source-node='true']", HTMLElement);
    queryElement(document, "[data-annotation-id='a1'] .content", HTMLElement).focus();
    expect(otherPreview.isConnected).toBe(true);
    expect(otherSource.hidden).toBe(true);

    controller.stop();

    expect(otherPreview.isConnected).toBe(false);
    expect(otherSource.hidden).toBe(false);
    expect(otherComment.hasAttribute("data-annotation-markdown-rendered")).toBe(false);
    expect(otherComment.hasAttribute("data-annotation-markdown-source")).toBe(false);
    expect(otherComment.querySelector("[data-annotation-markdown-placeholder='true']")).toBeNull();
  });

  test("cleans the current reader DOM if Zotero replaces the body after startup", async () => {
    document.body.innerHTML = '<div data-annotation-id="a1" class="annotation"><div class="comment"><div class="content">**bold**</div></div></div>';
    const adapter = createAnnotationSidebarAdapter({ document });
    const reader = { document };
    const controller = createReaderController({
      reader,
      adapter,
      renderer: { render: (source: string) => "<p>" + source + "</p>" },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();
    const replacementBody = document.body.cloneNode(true);
    document.documentElement.replaceChild(replacementBody, document.body);

    expect(document.querySelector("[data-annotation-markdown-preview='true']")).not.toBeNull();
    expect(queryElement(document, ".content", HTMLElement).hidden).toBe(true);

    controller.stop();

    expect(document.querySelector("[data-annotation-markdown-preview='true']")).toBeNull();
    expect(queryElement(document, ".content", HTMLElement).hidden).toBe(false);
    expect(document.querySelector("[data-annotation-markdown-rendered]")).toBeNull();
    expect(document.querySelector("[data-annotation-markdown-source]")).toBeNull();
  });

  test("continues cleaning live reader roots when a stale root throws", async () => {
    const staleRoot = document.body;
    const liveDocument = document.implementation.createHTMLDocument("replacement reader");
    const reader = { document };
    let staleRootIsDead = false;
    const clearRenderedState = vi.fn((cleanupRoot) => {
      if (staleRootIsDead && cleanupRoot === staleRoot) {
        throw new Error("can't access dead object");
      }
    });
    const controller = createReaderController({
      reader,
      adapter: {
        ...createAnnotationSidebarAdapter({ document }),
        clearRenderedState
      },
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver
    });

    await controller.start();
    clearRenderedState.mockClear();
    reader.document = liveDocument;
    staleRootIsDead = true;

    expect(() => controller.stop()).not.toThrow();
    expect(clearRenderedState).toHaveBeenCalledWith(staleRoot);
    expect(clearRenderedState).toHaveBeenCalledWith(liveDocument.body);
  });

  test("aggregates repeated shutdown cleanup failures into one warning", async () => {
    const staleRoot = document.body;
    const liveDocument = document.implementation.createHTMLDocument("replacement reader");
    const reader = { document };
    let cleanupShouldFail = false;
    const clearRenderedState = vi.fn(() => {
      if (cleanupShouldFail) {
        throw new Error("can't access dead object");
      }
    });
    const warn = vi.fn();
    const controller = createReaderController({
      reader,
      adapter: {
        ...createAnnotationSidebarAdapter({ document }),
        clearRenderedState
      },
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: missingMutationObserver,
      IntersectionObserver: missingIntersectionObserver,
      logger: { warn }
    });

    await controller.start();
    clearRenderedState.mockClear();
    reader.document = liveDocument;
    cleanupShouldFail = true;

    expect(() => controller.stop()).not.toThrow();
    expect(clearRenderedState).toHaveBeenCalledWith(staleRoot);
    expect(clearRenderedState).toHaveBeenCalledWith(liveDocument.body);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][1].message).toContain("skippedSteps=2");
    expect(warn.mock.calls[0][1].message).toContain("can't access dead object");
  });

  test("preserves native source DOM structure during editing", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" tabindex="0"># Title<br>line 2<br><br>- item</div></div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: undefined
    });

    await controller.start();
    const content = queryElement(document, ".content", HTMLElement);
    content.focus();

    expect(content.textContent).toBe("# Titleline 2- item");
    expect(content.innerHTML).toBe("# Title<br>line 2<br><br>- item");
    expect(content.style.whiteSpace).toBe("");

    controller.stop();
    vi.useRealTimers();
  });

  test("pauses lazy visibility rendering while an annotation editor has focus", async () => {
    const observed: Array<Element> = [];
    let visibilityCallback: ((FixtureIntersectionCallback)) | undefined;
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver(callback) {
      visibilityCallback = callback;
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
    });
    document.body.innerHTML = `
      <div id="root">
        <div data-annotation-id="a1" class="annotation selected">
          <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
        </div>
        <div data-annotation-id="a2"><div class="comment">**other**</div></div>
      </div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: undefined,
      IntersectionObserver: FakeIntersectionObserver
    });

    await controller.start();
    queryElement(document, ".content", HTMLElement).focus();
    requireValue(visibilityCallback)([{ target: observed[1], isIntersecting: true }]);

    expect(render).not.toHaveBeenCalled();
    expect(observed[1].querySelector(".annotation-markdown-rendered")).toBeNull();

    controller.stop();
  });

  test("disconnects lazy visibility observation while an annotation editor has focus", async () => {
    const observed: Array<Element> = [];
    const disconnect = vi.fn();
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver() {
      return {
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect
      };
    });
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
      </div>
      <div data-annotation-id="a2"><div class="comment">**other**</div></div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: undefined,
      IntersectionObserver: FakeIntersectionObserver
    });

    await controller.start();
    expect(observed).toHaveLength(2);

    queryElement(document, ".content", HTMLElement).focus();

    expect(disconnect).toHaveBeenCalledTimes(1);

    controller.stop();
  });

  test("restores lazy visibility observation after editing resumes", async () => {
    vi.useFakeTimers();
    const observerInstances: Array<ObserverSpies & {observed: Element[]}> = [];
    const FakeIntersectionObserver = intersectionObserverMock(function FakeIntersectionObserver() {
      const observed: Array<Element> = [];
      const instance = {
        observed,
        observe: vi.fn((node) => observed.push(node)),
        unobserve: vi.fn(),
        disconnect: vi.fn()
      };
      observerInstances.push(instance);
      return instance;
    });
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
      </div>
      <div data-annotation-id="a2"><div class="comment">**other**</div></div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: undefined,
      IntersectionObserver: FakeIntersectionObserver
    });

    await controller.start();
    queryElement(document, ".content", HTMLElement).focus();
    queryElement(document, "#outside", HTMLElement).focus();
    vi.runAllTimers();

    expect(observerInstances).toHaveLength(2);
    expect(observerInstances[1].observed).toEqual(Array.from(document.querySelectorAll(".comment")));

    controller.stop();
    vi.useRealTimers();
  });

  test("logs editing diagnostics when editing starts and resumes", async () => {
    vi.useFakeTimers();
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver() {
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div id="root">
        <div data-annotation-id="a1" class="annotation selected">
          <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
        </div>
      </div>
    `;
    const log = vi.fn();
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPerformanceDiagnosticsEnabled: () => true
      }),
      MutationObserver: FakeMutationObserver,
      logger: { log }
    });

    await controller.start();
    log.mockClear();
    const content = queryElement(document, ".content", HTMLElement);
    content.focus();
    queryElement(document, "#outside", HTMLElement).focus();
    vi.runAllTimers();

    expect(log).toHaveBeenCalledWith(expect.stringContaining("[annotation-markdown] edit pause"));
    expect(log).toHaveBeenCalledWith(expect.stringContaining("[annotation-markdown] edit resume"));

    controller.stop();
    vi.useRealTimers();
  });

  test("renders only the edited comment after annotation editing loses focus", async () => {
    vi.useFakeTimers();
    const callbacks: Array<(FixtureMutationCallback)> = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver(callback) {
      callbacks.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn() };
    });
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div id="root">
        <div data-annotation-id="a1" class="annotation selected">
          <div class="comment"><div class="content" tabindex="0">**editing**</div></div>
        </div>
        <div data-annotation-id="a2"><div class="comment">**other**</div></div>
      </div>
    `;
    const render = vi.fn((source: string) => `<p>${source.toUpperCase()}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    await controller.start();
    render.mockClear();
    const content = queryElement(document, ".content", HTMLElement);
    content.focus();
    content.textContent = "**changed**";
    queryElement(document, "#outside", HTMLElement).focus();
    vi.runAllTimers();

    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith("**changed**");
    expect(document.querySelector("[data-annotation-id='a1'] .annotation-markdown-rendered")?.innerHTML)
      .toBe("<p>**CHANGED**</p>");

    controller.stop();
    vi.useRealTimers();
  });

  test("does not rerender unchanged comments during repeated scans", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">$a^2$</div></div>`;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({
        isEnabled: () => true,
        isMathEnabled: () => true
      }),
      MutationObserver: undefined
    });

    controller.renderNow();
    controller.renderNow();

    expect(render).toHaveBeenCalledTimes(1);
  });

  test("skips render pass diagnostics by default", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**bold**</div></div>`;
    const log = vi.fn();
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: window.MutationObserver,
      logger: { log }
    });

    controller.renderNow();

    expect(log).not.toHaveBeenCalled();
  });

  test("logs render performance diagnostics when enabled", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**bold**</div></div>`;
    const log = vi.fn();
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPerformanceDiagnosticsEnabled: () => true
      }),
      MutationObserver: window.MutationObserver,
      logger: { log }
    });

    controller.renderNow();

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("[annotation-markdown] perf renderNow")
    );
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("nodes=1")
    );
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("[annotation-markdown] matched nodes:")
    );
    expect(log).toHaveBeenCalledWith(expect.stringContaining("**bold**"));
  });

  test("logs a DOM summary when no comment nodes are found", () => {
    document.body.innerHTML = `
      <div class="sidebar annotations-pane">
        <div class="reader-annotation" data-id="a1">**bold**</div>
      </div>
    `;
    const log = vi.fn();
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPerformanceDiagnosticsEnabled: () => true
      }),
      MutationObserver: window.MutationObserver,
      logger: { log }
    });

    controller.renderNow();

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("[annotation-markdown] zero-node DOM summary:")
    );
    expect(log).toHaveBeenCalledWith(expect.stringContaining("reader-annotation"));
  });

  test("lightweight mode renders selected comments and skips the rest", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected"><div class="comment">**selected**</div></div>
      <div data-annotation-id="a2" class="annotation"><div class="comment">**other**</div></div>
    `;
    const render = vi.fn((source: string) => `<p>${source}</p>`);
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render },
      settings: createSettingsStub({
        isEnabled: () => true,
        isLightweightModeEnabled: () => true
      }),
      MutationObserver: undefined
    });

    controller.renderNow();

    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith("**selected**");
    expect(document.querySelector("[data-annotation-id='a1'] .annotation-markdown-rendered")?.innerHTML)
      .toBe("<p>**selected**</p>");
    expect(document.querySelector("[data-annotation-id='a2'] .annotation-markdown-rendered")).toBeNull();
  });

  test("lightweight mode restores previously rendered comments outside the active target", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected"><div class="comment">**selected**</div></div>
      <div data-annotation-id="a2" class="annotation"><div class="comment">**other**</div></div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });
    const otherComment = queryElement(document, "[data-annotation-id='a2'] .comment", HTMLElement);
    adapter.applyRenderedHtml(otherComment, "<p>**other**</p>");
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({
        isEnabled: () => true,
        isLightweightModeEnabled: () => true
      }),
      MutationObserver: undefined
    });

    controller.renderNow();

    expect(otherComment.textContent).toBe("**other**");
    expect(adapter.isRendered(otherComment)).toBe(false);
  });

  test("disabled settings restore rendered source text and skip rendering", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**bold**</div></div>`;
    const adapter = createAnnotationSidebarAdapter({ document });
    const node = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
    adapter.releaseRenderedHtml(node);
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: vi.fn() },
      settings: createSettingsStub({ isEnabled: () => false }),
      MutationObserver: window.MutationObserver
    });

    controller.renderNow();

    expect(node.textContent).toBe("**bold**");
    expect(adapter.isRendered(node)).toBe(false);
    expect(adapter.hasPreview(node)).toBe(false);
  });

  test("disabled settings start without Reader observers or injected styles", async () => {
    const observe = vi.fn();
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver() {
      return { observe, disconnect: vi.fn() };
    });
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**bold**</div></div>`;
    const adapter = createAnnotationSidebarAdapter({ document });
    const node = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: vi.fn() },
      settings: createSettingsStub({ isEnabled: () => false }),
      MutationObserver: FakeMutationObserver,
      styleText: ".annotation-markdown-rendered { display: block; }"
    });

    await controller.start();

    expect(FakeMutationObserver).not.toHaveBeenCalled();
    expect(observe).not.toHaveBeenCalled();
    expect(document.querySelector("style[data-annotation-markdown-style='true']")).toBeNull();
    expect(adapter.hasPreview(node)).toBe(false);
    expect(node.textContent).toBe("**bold**");
    controller.stop();
  });

  test("refresh attaches and removes Reader observers as the feature is enabled and disabled", async () => {
    let enabled = false;
    const observerInstances: ObserverSpies[] = [];
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver() {
      const instance = { observe: vi.fn(), disconnect: vi.fn() };
      observerInstances.push(instance);
      return instance;
    });
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**bold**</div></div>`;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => enabled }),
      MutationObserver: FakeMutationObserver,
      styleText: ".annotation-markdown-rendered { display: block; }"
    });

    await controller.start();
    expect(observerInstances).toHaveLength(0);

    enabled = true;
    requireValue(controller.refresh).call(controller);
    expect(observerInstances.length).toBeGreaterThan(0);
    expect(observerInstances.every(instance => instance.observe.mock.calls.length > 0)).toBe(true);
    expect(document.querySelector("style[data-annotation-markdown-style='true']")).not.toBeNull();

    enabled = false;
    requireValue(controller.refresh).call(controller);
    expect(observerInstances.every(instance => instance.disconnect.mock.calls.length > 0)).toBe(true);
    expect(document.querySelector("style[data-annotation-markdown-style='true']")).toBeNull();
    controller.stop();
  });

  test("rerenders edited source text after editing loses focus", () => {
    const requestAnimationFrame = globalThis.requestAnimationFrame;
    const callbacks: Array<(FrameRequestCallback)> = [];
    globalThis.requestAnimationFrame = (callback) => {
      callbacks.push(callback);
      return callbacks.length;
    };

    try {
      document.body.innerHTML = `<button id="outside">outside</button><div data-annotation-id="a1" class="annotation selected"><div class="comment"><div class="content" tabindex="0">**bold**</div></div></div>`;
      const adapter = createAnnotationSidebarAdapter({ document });
      const controller = createReaderController({
        reader: { document },
        adapter,
        renderer: { render: (source: string) => `<p>${source.toUpperCase()}</p>` },
        settings: createSettingsStub({ isEnabled: () => true }),
        MutationObserver: undefined
      });

      controller.renderNow();
      const comment = queryElement(document, ".comment");
      const content = queryElement(comment, ".content", HTMLElement);
      queryElement(comment, ".annotation-markdown-rendered").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      callbacks[0](0);

      content.textContent = "**changed**";
      queryElement(document, "#outside", HTMLElement).focus();
      content.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      controller.renderNow();

      expect(content.hidden).toBe(true);
      expect(queryElement(comment, ".annotation-markdown-rendered", HTMLElement)?.hidden).toBe(false);
      expect(comment.querySelector(".annotation-markdown-rendered")?.innerHTML).toBe("<p>**CHANGED**</p>");
    } finally {
      globalThis.requestAnimationFrame = requestAnimationFrame;
    }
  });

  test("disconnects the mutation observer on stop", () => {
    document.body.innerHTML = `<div></div>`;
    const disconnect = vi.fn();
    const observe = vi.fn();
    const FakeMutationObserver = mutationObserverMock(function FakeMutationObserver() {
      return { observe, disconnect };
    });
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: FakeMutationObserver
    });

    controller.start();
    controller.stop();

    expect(observe).toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalled();
  });

  test("injects and removes reader styles from provided css text", () => {
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: window.MutationObserver,
      styleText: ".annotation-markdown-rendered { line-height: inherit; }"
    });

    controller.start();

    const style = document.querySelector("style[data-annotation-markdown-style='true']");
    expect(style?.textContent).toContain("annotation-markdown-rendered");

    controller.stop();

    expect(document.querySelector("style[data-annotation-markdown-style='true']")).toBeNull();
  });

  test("injects markdown preview font scale as a css variable", () => {
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({
        isEnabled: () => true,
        getFontScale: () => 1.2
      }),
      MutationObserver: window.MutationObserver,
      styleText: ".annotation-markdown-rendered { line-height: inherit; }"
    });

    controller.start();

    const style = document.querySelector("style[data-annotation-markdown-style='true']");
    expect(style?.textContent).toContain("--annotation-markdown-font-scale: 1.2em");

    controller.stop();
  });

  test("refresh updates injected styles with current font scale", () => {
    let fontScale = 1;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({
        isEnabled: () => true,
        getFontScale: () => fontScale
      }),
      MutationObserver: window.MutationObserver,
      styleText: ".annotation-markdown-rendered { font-size: var(--annotation-markdown-font-scale, 1em); }"
    });

    controller.start();
    fontScale = 2;
    requireValue(controller.refresh).call(controller);

    const style = document.querySelector("style[data-annotation-markdown-style='true']");
    expect(style?.textContent).toContain("--annotation-markdown-font-scale: 2em");

    controller.stop();
  });

  test("pastes plain text only inside annotation comment editors", async () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1">
        <div class="comment"><div class="content" contenteditable="true"></div></div>
      </div>
      <input id="outside">
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPlainTextPasteEnabled: () => true
      }),
      MutationObserver: undefined
    });

    await controller.start();

    const content = queryElement(document, ".content");
    const annotationPaste = createPasteEvent("line 1\nline 2");
    content.dispatchEvent(annotationPaste);

    const outsidePaste = createPasteEvent("outside");
    queryElement(document, "#outside").dispatchEvent(outsidePaste);

    expect(annotationPaste.defaultPrevented).toBe(true);
    expect(content.textContent).toBe("line 1\nline 2");
    expect(outsidePaste.defaultPrevented).toBe(false);

    controller.stop();
  });

  test("leaves fast editor textarea paste native so Gecko can record undo", async () => {
    document.body.innerHTML = "";
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPlainTextPasteEnabled: () => true
      }),
      MutationObserver: undefined
    });

    await controller.start();
    document.body.innerHTML = `
      <div data-annotation-id="a1">
        <div class="comment">
          <div data-annotation-markdown-fast-editor="true">
            <textarea class="content">before</textarea>
          </div>
        </div>
      </div>
    `;
    const textarea = queryElement(document, "textarea", HTMLTextAreaElement);
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    const paste = createPasteEvent(" pasted");

    textarea.dispatchEvent(paste);

    expect(paste.defaultPrevented).toBe(false);
    // jsdom does not perform the browser's default paste. An unchanged value
    // proves the plugin did not replace it with a synthetic, non-undoable edit.
    expect(textarea.value).toBe("before");

    controller.stop();
  });

  test("does not intercept annotation paste when plain text paste is disabled", async () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1">
        <div class="comment"><div class="content" contenteditable="true"></div></div>
      </div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: { render: (source: string) => source },
      settings: createSettingsStub({
        isEnabled: () => true,
        isPlainTextPasteEnabled: () => false
      }),
      MutationObserver: undefined
    });

    await controller.start();

    const paste = createPasteEvent("line 1\nline 2");
    queryElement(document, ".content").dispatchEvent(paste);

    expect(paste.defaultPrevented).toBe(false);

    controller.stop();
  });

  test("clears stale adapter state before rendering on start", async () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment">**bold**</div></div>`;
    const clearRenderedState = vi.fn();
    const adapter = {
      ...createAnnotationSidebarAdapter({ document }),
      clearRenderedState
    };
    const controller = createReaderController({
      reader: { document },
      adapter,
      renderer: { render: (source: string) => `<p>${source}</p>` },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: undefined
    });

    await controller.start();

    expect(clearRenderedState).toHaveBeenCalledWith(document.body);
  });

  test("one broken annotation does not stop other annotations from rendering", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1"><div class="comment">bad</div></div>
      <div data-annotation-id="a2"><div class="comment">good</div></div>
    `;
    const controller = createReaderController({
      reader: { document },
      adapter: createAnnotationSidebarAdapter({ document }),
      renderer: {
        render(source: string) {
          if (source === "bad") {
            throw new Error("broken");
          }
          return `<p>${source}</p>`;
        }
      },
      settings: createSettingsStub({ isEnabled: () => true }),
      MutationObserver: window.MutationObserver
    });

    controller.renderNow();

    expect(document.querySelectorAll(".comment")[0].textContent).toBe("bad");
    expect(document.querySelectorAll(".comment")[1].querySelector(".annotation-markdown-rendered")?.innerHTML).toBe("<p>good</p>");
  });
});

function createPasteEvent(text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      getData: vi.fn((type: string) => (type === "text/plain" ? text : ""))
    }
  });
  return event;
}
