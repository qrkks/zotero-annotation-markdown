import { describe, expect, test, vi } from "vitest";
import { createAnnotationSidebarAdapter } from "../src/annotation-sidebar-adapter.ts";
import { fixtureRect, queryElement, requireElement, requireValue } from "./helpers/dom.ts";

describe("createAnnotationSidebarAdapter", () => {
  test("keeps decorated preview children for unchanged HTML and restores released previews", () => {
    document.body.innerHTML = '<div class="annotation-popup"><div class="comment"><div class="content">source</div></div></div>';
    const adapter = createAnnotationSidebarAdapter({ document });
    const comment = queryElement(document, ".comment", HTMLElement);
    const html = '<span class="katex-display"><span class="katex"><math><mi>x</mi></math></span></span>';
    adapter.applyRenderedHtml(comment, html);
    const preview = queryElement(comment, ".annotation-markdown-rendered");
    const math = preview.firstElementChild;
    requireValue(math).setAttribute("tabindex", "0");
    requireValue(math).scrollLeft = 600;

    adapter.applyRenderedHtml(comment, html);
    expect(preview.firstElementChild).toBe(math);
    expect(requireValue(math).scrollLeft).toBe(600);

    expect(adapter.releaseRenderedHtml(comment)).toBe(true);
    expect(preview.textContent).toBe("source");
    adapter.applyRenderedHtml(comment, html);
    expect(queryElement(preview, "math mi").textContent).toBe("x");
    expect(preview.hasAttribute("data-annotation-markdown-placeholder")).toBe(false);

    adapter.applyRenderedHtml(comment, "<p>changed</p>");
    expect(preview.innerHTML).toBe("<p>changed</p>");
    adapter.clearRenderedState();
  });

  test("commits a fast editor draft on blur through the annotation update callback", () => {
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="true">**old**</div>
          </div>
        </div>
      </div>
    `;
    const content = queryElement(document, ".content");
    const input = vi.fn();
    const commitComment = vi.fn(() => true);
    content.addEventListener("input", input);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const comment = queryElement(document, ".comment", HTMLElement);

    adapter.applyRenderedHtml(comment, "<strong>old</strong>");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    const editor = queryElement(comment, "[data-annotation-markdown-fast-editor='true']", HTMLElement);
    const textarea = queryElement(editor, "textarea", HTMLTextAreaElement);
    textarea.value = "**new**\n\nsecond line";
    textarea.focus();
    queryElement(document, "#outside", HTMLElement).focus();

    expect(content.textContent).toBe("**old**");
    expect(input).not.toHaveBeenCalled();
    expect(commitComment).toHaveBeenCalledWith("a1", "**new**\n\nsecond line");
    expect(comment.getAttribute("data-annotation-markdown-source")).toBe("**new**\n\nsecond line");
    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
    expect(editor.querySelector("button")).toBeNull();
  });

  test("saves a fast editor draft when Escape is pressed", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="true">**old**</div>
          </div>
        </div>
      </div>
    `;
    const content = queryElement(document, ".content");
    const input = vi.fn();
    const commitComment = vi.fn(() => true);
    content.addEventListener("input", input);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const comment = queryElement(document, ".comment", HTMLElement);

    adapter.applyRenderedHtml(comment, "<strong>old</strong>");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    const editor = queryElement(comment, "[data-annotation-markdown-fast-editor='true']", HTMLElement);
    const textarea = queryElement(editor, "textarea", HTMLTextAreaElement);
    textarea.value = "save me";
    textarea.dispatchEvent(new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Escape"
    }));

    expect(content.textContent).toBe("**old**");
    expect(input).not.toHaveBeenCalled();
    expect(commitComment).toHaveBeenCalledWith("a1", "save me");
    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
  });

  test("restores the native popup Add Comment entry when an empty fast editor closes", () => {
    document.body.innerHTML = `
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
    const comment = queryElement(document, ".comment");
    const nativeEditor = queryElement(comment, ".editor", HTMLElement);

    expect(adapter.tryShowFastEditorForTarget(comment.querySelector(".content"))).toBe(true);
    expect(nativeEditor.hidden).toBe(true);
    expect(nativeEditor.getAttribute("data-annotation-markdown-source-hidden")).toBe("true");

    expect(adapter.closeActiveFastEditor()).toBe(true);

    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
    expect(nativeEditor.hidden).toBe(false);
    expect(nativeEditor.style.display).toBe("");
    expect(nativeEditor.hasAttribute("data-annotation-markdown-source-hidden")).toBe(false);
    expect(queryElement(comment, ".renderer").textContent).toBe("Add comment");
  });

  test("uses the first Escape to save and exit popup editing before Zotero closes the popup", () => {
    document.body.innerHTML = `
      <div class="annotation-popup">
        <div class="preview"><div class="comment"><div class="editor">
          <div id="ABC12345" class="content" contenteditable="true">**old**</div>
          <div class="renderer"></div>
        </div></div></div>
      </div>
    `;
    let selectionTriggeredFromView = true;
    const closePopup = vi.fn(() => document.querySelector(".annotation-popup")?.remove());
    const hostKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.activeElement?.closest(".annotation .content")) {
        if (selectionTriggeredFromView) closePopup();
        return;
      }
      closePopup();
    };
    window.addEventListener("keydown", hostKeyDown, true);
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment,
      beginFastEditorKeyboardGuard: () => {
        const previous = selectionTriggeredFromView;
        selectionTriggeredFromView = false;
        return () => { selectionTriggeredFromView = previous; };
      }
    });

    try {
      const comment = queryElement(document, ".comment", HTMLElement);
      adapter.applyRenderedHtml(comment, "<p><strong>old</strong></p>");
      queryElement(comment, "[data-annotation-markdown-preview='true']")
        .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
      textarea.value = "**new**";
      textarea.focus();

      textarea.dispatchEvent(new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Escape"
      }));

      expect(closePopup).not.toHaveBeenCalled();
      expect(document.querySelector(".annotation-popup")).not.toBeNull();
      expect(commitComment).toHaveBeenCalledWith("ABC12345", "**new**");
      expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
      expect(selectionTriggeredFromView).toBe(true);

      queryElement(document, ".annotation-popup").dispatchEvent(new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Escape"
      }));

      expect(closePopup).toHaveBeenCalledOnce();
      expect(document.querySelector(".annotation-popup")).toBeNull();
    } finally {
      window.removeEventListener("keydown", hostKeyDown, true);
    }
  });

  test("keeps popup editing active when Escape cannot save", () => {
    const requestAnimationFrame = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = (callback) => {
      callback(0);
      return 1;
    };
    document.body.innerHTML = `
      <div class="annotation-popup"><div class="preview"><div class="comment"><div class="editor">
        <div id="ABC12345" class="content" contenteditable="true">old</div>
        <div class="renderer"></div>
      </div></div></div></div>
    `;
    let selectionTriggeredFromView = true;
    const closePopup = vi.fn(() => document.querySelector(".annotation-popup")?.remove());
    const hostKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.activeElement?.closest(".annotation .content") && !selectionTriggeredFromView) return;
      closePopup();
    };
    window.addEventListener("keydown", hostKeyDown, true);
    const commitComment = vi.fn(() => false);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment,
      beginFastEditorKeyboardGuard: () => {
        const previous = selectionTriggeredFromView;
        selectionTriggeredFromView = false;
        return () => { selectionTriggeredFromView = previous; };
      }
    });

    try {
      const comment = queryElement(document, ".comment", HTMLElement);
      adapter.applyRenderedHtml(comment, "<p>old</p>");
      queryElement(comment, "[data-annotation-markdown-preview='true']")
        .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
      textarea.value = "unsaved";
      textarea.focus();
      textarea.dispatchEvent(new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Escape"
      }));

      expect(closePopup).not.toHaveBeenCalled();
      expect(document.querySelector(".annotation-popup")).not.toBeNull();
      expect(comment.querySelector("[data-annotation-markdown-fast-editor='true'] textarea")).toBe(textarea);
      expect(document.activeElement).toBe(textarea);
      expect(selectionTriggeredFromView).toBe(false);

      commitComment.mockReturnValue(true);
      expect(adapter.closeActiveFastEditor()).toBe(true);
    } finally {
      globalThis.requestAnimationFrame = requestAnimationFrame;
      window.removeEventListener("keydown", hostKeyDown, true);
    }
  });

  test("leaves popup Escape to an active IME composition", () => {
    document.body.innerHTML = `
      <div class="annotation-popup"><div class="preview"><div class="comment"><div class="editor">
        <div id="ABC12345" class="content" contenteditable="true">old</div>
        <div class="renderer"></div>
      </div></div></div></div>
    `;
    let selectionTriggeredFromView = true;
    const closePopup = vi.fn(() => document.querySelector(".annotation-popup")?.remove());
    const hostKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.activeElement?.closest(".annotation .content") && !selectionTriggeredFromView) return;
      closePopup();
    };
    window.addEventListener("keydown", hostKeyDown, true);
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment,
      beginFastEditorKeyboardGuard: () => {
        const previous = selectionTriggeredFromView;
        selectionTriggeredFromView = false;
        return () => { selectionTriggeredFromView = previous; };
      }
    });

    try {
      const comment = queryElement(document, ".comment", HTMLElement);
      adapter.applyRenderedHtml(comment, "<p>old</p>");
      queryElement(comment, "[data-annotation-markdown-preview='true']")
        .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
      textarea.focus();
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        isComposing: true,
        key: "Escape"
      });
      textarea.dispatchEvent(event);

      expect(event.isComposing).toBe(true);
      expect(event.defaultPrevented).toBe(false);
      expect(closePopup).not.toHaveBeenCalled();
      expect(commitComment).not.toHaveBeenCalled();
      expect(comment.querySelector("[data-annotation-markdown-fast-editor='true'] textarea")).toBe(textarea);

      expect(adapter.closeActiveFastEditor()).toBe(true);
    } finally {
      window.removeEventListener("keydown", hostKeyDown, true);
    }
  });

  test.each(["Backspace", "Delete"] as const)(
    "keeps %s inside the fast editor despite Zotero's window capture shortcut",
    (key) => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content">draft</div></div>
      </div>
    `;
    let nativeCommentDeletionEnabled = true;
    const deleteAnnotation = vi.fn();
    const hostKeyDown = (event: KeyboardEvent) => {
      if (!["Backspace", "Delete"].includes(event.key)) {
        return;
      }
      if (requireElement(event.target, HTMLElement).closest(".content") && !nativeCommentDeletionEnabled) {
        return;
      }
      deleteAnnotation();
      event.preventDefault();
    };
    window.addEventListener("keydown", hostKeyDown, true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true),
      beginFastEditorKeyboardGuard: () => {
        const previous = nativeCommentDeletionEnabled;
        nativeCommentDeletionEnabled = false;
        return () => { nativeCommentDeletionEnabled = previous; };
      }
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>draft</p>");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
    textarea.focus();
    const event = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key
    });

    textarea.dispatchEvent(event);

    expect(textarea.classList).toContain("content");
    expect(deleteAnnotation).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    textarea.blur();
    expect(nativeCommentDeletionEnabled).toBe(true);
    window.removeEventListener("keydown", hostKeyDown, true);
  });

  test.each(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"] as const)(
    "keeps %s available for textarea caret movement",
    (key) => {
      document.body.innerHTML = `
        <button id="outside">outside</button>
        <div data-annotation-id="a1" class="annotation selected">
          <div class="comment"><div class="content">draft</div></div>
        </div>
      `;
      const navigateReader = vi.fn();
      const hostKeyDown = (event: KeyboardEvent) => {
        const content = document.activeElement?.closest(".comment .content");
        if (key === event.key && content && !requireElement(content, HTMLElement).innerText) {
          navigateReader();
          queryElement(document, "#outside", HTMLElement).focus();
        }
        if (
          key === event.key &&
          !requireElement(event.target, HTMLElement).closest('[contenteditable], input[type="text"], .preview-popup')
        ) {
          event.preventDefault();
        }
      };
      window.addEventListener("keydown", hostKeyDown, true);
      const adapter = createAnnotationSidebarAdapter({
        document,
        isFastEditorEnabled: () => true,
        commitComment: vi.fn(() => true)
      });
      const comment = queryElement(document, ".comment", HTMLElement);
      adapter.applyRenderedHtml(comment, "<p>draft</p>");
      queryElement(comment, ".annotation-markdown-rendered")
        .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
      textarea.focus();
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key
      });

      textarea.dispatchEvent(event);

      expect(navigateReader).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(textarea);
      window.removeEventListener("keydown", hostKeyDown, true);
    }
  );

  test("marks the fast textarea as a Zotero text box for Ctrl+A", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content">select me</div></div>
      </div>
    `;
    const selectAnnotations = vi.fn();
    const hostKeyDown = (event: KeyboardEvent) => {
      const isZoteroTextBox = (
        requireElement(event.target, HTMLElement).nodeName === "INPUT" && requireElement(event.target, HTMLInputElement).type === "text"
      ) || requireElement(event.target, HTMLElement).getAttribute("contenteditable") === "true";
      if (event.ctrlKey && event.key === "a" && !isZoteroTextBox) {
        event.preventDefault();
        selectAnnotations();
      }
    };
    window.addEventListener("keydown", hostKeyDown, true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>select me</p>");

    try {
      queryElement(comment, ".annotation-markdown-rendered")
        .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        key: "a"
      });

      textarea.dispatchEvent(event);

      expect(textarea.getAttribute("contenteditable")).toBe("true");
      expect(event.defaultPrevented).toBe(false);
      expect(selectAnnotations).not.toHaveBeenCalled();
    } finally {
      adapter.clearRenderedState(document);
      window.removeEventListener("keydown", hostKeyDown, true);
    }
  });

  test("keeps the annotation identity when Zotero refreshes an empty editor while it is open", () => {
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
    const row = queryElement(document, ".annotation");
    const comment = queryElement(document, ".comment");

    adapter.tryShowFastEditorForTarget(document.querySelector(".renderer"));
    const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
    textarea.value = "saved after refresh";
    textarea.focus();

    row.removeAttribute("data-sidebar-annotation-id");
    queryElement(comment, ".expandable-editor").replaceWith(
      Object.assign(document.createElement("div"), {
        className: "expandable-editor",
        innerHTML: '<div class="content" placeholder="Add comment"></div><div class="renderer"></div>'
      })
    );
    queryElement(document, "#outside", HTMLElement).focus();

    expect(commitComment).toHaveBeenCalledWith("a1", "saved after refresh");
    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
  });

  test("reopens a newly committed empty-origin comment after Zotero replaces its DOM", () => {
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
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });

    adapter.tryShowFastEditorForAnnotationID("a1");
    const firstTextarea = queryElement(document, "textarea", HTMLTextAreaElement);
    firstTextarea.value = "saved source";
    firstTextarea.focus();
    queryElement(document, "#outside", HTMLElement).focus();

    queryElement(document, ".comment").replaceWith(
      Object.assign(document.createElement("div"), {
        className: "comment",
        innerHTML: `
          <div class="expandable-editor">
            <div class="content" contenteditable="false" placeholder="Add comment"></div>
            <div class="renderer"></div>
          </div>
        `
      })
    );
    adapter.tryShowFastEditorForAnnotationID("a1");

    const reopenedTextarea = queryElement(document, "textarea", HTMLTextAreaElement);
    expect(reopenedTextarea.value).toBe("saved source");

    reopenedTextarea.focus();
    queryElement(document, "#outside", HTMLElement).focus();
    const refreshedContent = queryElement(document, ".comment .content");
    refreshedContent.textContent = "saved source";
    expect(adapter.getSourceText(document.querySelector(".comment"))).toBe("saved source");

    refreshedContent.textContent = "remote source";
    expect(adapter.getSourceText(document.querySelector(".comment"))).toBe("remote source");
  });

  test("uses a taller auto-growing editor for existing text but keeps an empty draft compact", () => {
    document.body.innerHTML = `
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content">existing text</div></div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>existing text</p>");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    expect(queryElement(comment, "textarea", HTMLTextAreaElement).rows).toBe(3);

    document.body.innerHTML = `
      <div data-sidebar-annotation-id="a2" class="annotation selected">
        <div class="comment"><div class="expandable-editor"><div class="content" placeholder="Add comment"></div><div class="renderer"></div></div></div>
      </div>
    `;
    const emptyAdapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    emptyAdapter.tryShowFastEditorForTarget(document.querySelector(".renderer"));

    expect(queryElement(document, "textarea", HTMLTextAreaElement).rows).toBe(1);
  });

  test("does not notify Zotero when a fast editor closes without changes", () => {
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="true">unchanged</div>
          </div>
        </div>
      </div>
    `;
    const content = queryElement(document, ".content");
    const input = vi.fn();
    content.addEventListener("input", input);
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>unchanged</p>");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    queryElement(comment, "textarea", HTMLTextAreaElement).focus();
    queryElement(document, "#outside", HTMLElement).focus();

    expect(input).not.toHaveBeenCalled();
    expect(commitComment).not.toHaveBeenCalled();
    expect(content.textContent).toBe("unchanged");
  });

  test("stops selected preview pointerdown before Zotero can open its native editor", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="true">**old**</div>
          </div>
        </div>
      </div>
    `;
    const hostPointerDown = vi.fn();
    queryElement(document, ".annotation").addEventListener("pointerdown", hostPointerDown);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<strong>old</strong>");

    const event = new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0
    });
    queryElement(comment, ".annotation-markdown-rendered").dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(hostPointerDown).not.toHaveBeenCalled();
    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).not.toBeNull();
  });

  test("does not open the fast editor before Zotero selects the annotation row", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="true">**old**</div>
          </div>
        </div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const comment = queryElement(document, ".comment", HTMLElement);

    adapter.applyRenderedHtml(comment, "<strong>old</strong>");
    queryElement(document, ".annotation").classList.remove("selected");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
  });

  test.each(["annotation selected", "annotation-popup"])("keeps a read-only %s comment in preview mode", (containerClass) => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="${containerClass}">
        <div class="preview read-only">
          <div class="comment"><div class="editor read-only"><div class="content">**old**</div></div></div>
        </div>
      </div>
    `;
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({ document, isFastEditorEnabled: () => true, commitComment });
    const comment = queryElement(document, ".comment", HTMLElement);
    const nativeContent = queryElement(comment, ".content");
    adapter.applyRenderedHtml(comment, "<strong>old</strong>");
    const preview = queryElement(comment, ".annotation-markdown-rendered", HTMLElement);

    expect(adapter.tryShowFastEditorForTarget(nativeContent)).toBe(false);
    expect(adapter.tryShowFastEditorForAnnotationID("a1")).toBe(false);
    preview.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    expect(adapter.hasActiveFastEditor()).toBe(false);
    expect(preview.hidden).toBe(false);
    expect(commitComment).not.toHaveBeenCalled();
  });

  test("cleans a fast editor and restores Zotero source on plugin reset", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="true">**old**</div>
          </div>
        </div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const comment = queryElement(document, ".comment", HTMLElement);

    adapter.applyRenderedHtml(comment, "<strong>old</strong>");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    adapter.clearRenderedState(document);

    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
    expect(queryElement(document, ".content", HTMLElement).hidden).toBe(false);
    expect(comment.classList.contains("annotation-markdown-editing")).toBe(false);
  });

  test("saves a changed draft once before reset removes the editor", async () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content">old</div></div>
      </div>
    `;
    const commitComment = vi.fn(() => true);
    const endKeyboardGuard = vi.fn();
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment,
      beginFastEditorKeyboardGuard: () => endKeyboardGuard
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>old</p>");
    adapter.tryShowFastEditorForAnnotationID("a1");
    const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
    textarea.value = "saved during reset";
    const closed = vi.fn();
    comment.addEventListener("annotation-markdown-fast-editor-closed", closed);

    adapter.clearRenderedState(document);
    adapter.clearRenderedState(document);
    await Promise.resolve();

    expect(commitComment).toHaveBeenCalledExactlyOnceWith("a1", "saved during reset");
    expect(closed).toHaveBeenCalledOnce();
    expect(endKeyboardGuard).toHaveBeenCalledOnce();
    expect(adapter.hasActiveFastEditor()).toBe(false);
    expect(comment.querySelector("textarea")).toBeNull();
    expect(comment.querySelector(".annotation-markdown-rendered")).toBeNull();
    expect(queryElement(comment, ".content", HTMLElement).hidden).toBe(false);
    expect(comment.classList.contains("annotation-markdown-editing")).toBe(false);
  });

  test.each(["false", "throw"] as const)("preserves an unsaved draft across reset and a new bundle when saving returns %s", async failure => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content">old</div></div>
      </div>
    `;
    let canSave = false;
    const commitComment = vi.fn(() => {
      if (!canSave && failure === "throw") throw new Error("host unavailable");
      return canSave;
    });
    const endKeyboardGuard = vi.fn();
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment,
      beginFastEditorKeyboardGuard: () => endKeyboardGuard,
      getLocale: () => "zh-CN"
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>old</p>");
    adapter.tryShowFastEditorForAnnotationID("a1");
    const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
    textarea.value = "unsaved draft";
    const closed = vi.fn();
    comment.addEventListener("annotation-markdown-fast-editor-closed", closed);

    expect(() => adapter.clearRenderedState(document)).not.toThrow();
    expect(commitComment).toHaveBeenCalledTimes(1);
    expect(textarea.isConnected).toBe(true);
    expect(textarea.value).toBe("unsaved draft");
    expect(queryElement(comment, "[role='status']").textContent).toContain("更改尚未保存");
    expect(queryElement(comment, ".content", HTMLElement).textContent).toBe("old");
    expect(comment.hasAttribute("data-annotation-markdown-fast-editor-committed")).toBe(false);
    expect(endKeyboardGuard).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();

    // A new bootstrap bundle has different module-local WeakMaps, while the old
    // editor still owns the only copy of the changed draft and its save bridge.
    vi.resetModules();
    const reloaded = await import("../src/annotation-sidebar-adapter.ts");
    const replacementCommit = vi.fn(() => true);
    const replacement = reloaded.createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: replacementCommit,
      getLocale: () => "zh-CN"
    });
    replacement.clearRenderedState(document);
    replacement.applyRenderedHtml(comment, "<p>must not overwrite the draft</p>");

    expect(commitComment).toHaveBeenCalledTimes(2);
    expect(replacementCommit).not.toHaveBeenCalled();
    expect(replacement.hasActiveFastEditor()).toBe(true);
    expect(replacement.findCommentNodes()).not.toContain(comment);
    expect(queryElement(comment, "textarea", HTMLTextAreaElement)).toBe(textarea);
    expect(textarea.value).toBe("unsaved draft");
    expect(queryElement(comment, ".content", HTMLElement).textContent).toBe("old");
    expect(queryElement(comment, "[role='status']").textContent).toContain("更改尚未保存");
    expect(closed).not.toHaveBeenCalled();

    canSave = true;
    expect(replacement.closeActiveFastEditor()).toBe(true);
    replacement.clearRenderedState(document);
    await Promise.resolve();
    expect(commitComment).toHaveBeenCalledTimes(3);
    expect(commitComment).toHaveBeenLastCalledWith("a1", "unsaved draft");
    expect(replacementCommit).not.toHaveBeenCalled();
    expect(closed).toHaveBeenCalledOnce();
    expect(endKeyboardGuard).toHaveBeenCalledOnce();
    expect(textarea.isConnected).toBe(false);
  });

  test("preserves a legacy editor draft when its owning cleanup listener is unavailable", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment annotation-markdown-editing annotation-markdown-fast-editing">
          <div class="content" hidden data-annotation-markdown-source-hidden="true">old</div>
          <div data-annotation-markdown-fast-editor="true"><textarea>legacy unsaved draft</textarea></div>
        </div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document, getLocale: () => "en-US" });
    const comment = queryElement(document, ".comment", HTMLElement);
    const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);

    adapter.clearRenderedState(document);

    expect(textarea.isConnected).toBe(true);
    expect(textarea.value).toBe("legacy unsaved draft");
    expect(adapter.isEditable(comment)).toBe(true);
    expect(adapter.closeActiveFastEditor()).toBe(false);
    expect(queryElement(comment, ".content", HTMLElement).hidden).toBe(true);
    expect(queryElement(comment, "[role='status']").textContent).toContain("Changes have not been saved");
    expect(comment.hasAttribute("data-annotation-markdown-fast-editor-committed")).toBe(false);
  });

  test("recovers a failed detached draft without preserving stale host rows or blocking other reset cleanup", async () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content">old</div></div>
      </div>
      <div data-annotation-id="a2" class="annotation">
        <div class="comment"><div class="content">other source</div></div>
      </div>
    `;
    let canSave = false;
    const commitComment = vi.fn(() => canSave);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment,
      getLocale: () => "zh-CN"
    });
    const oldRow = queryElement(document, "[data-annotation-id='a1']", HTMLElement);
    const oldSource = queryElement(oldRow, ".content", HTMLElement);
    adapter.tryShowFastEditorForAnnotationID("a1");
    const editor = queryElement(oldRow, "[data-annotation-markdown-fast-editor]", HTMLElement);
    const textarea = queryElement(editor, "textarea", HTMLTextAreaElement);
    textarea.value = "detached unsaved draft";
    const newRow = document.createElement("div");
    newRow.setAttribute("data-annotation-id", "a1");
    newRow.className = "annotation selected";
    newRow.innerHTML = '<div class="comment"><div class="content">native replacement</div></div>';

    oldRow.replaceWith(newRow);
    await vi.waitFor(() => expect(editor.parentElement).toBe(document.body));

    expect(commitComment).toHaveBeenCalledExactlyOnceWith("a1", "detached unsaved draft");
    expect(oldRow.isConnected).toBe(false);
    expect(oldSource.textContent).toBe("old");
    expect(editor.getAttribute("role")).toBe("region");
    expect(editor.getAttribute("aria-label")).toBe("未保存的批注草稿");
    expect(editor.style.position).toBe("fixed");
    expect(textarea.value).toBe("detached unsaved draft");
    const otherComment = queryElement(document, "[data-annotation-id='a2'] .comment", HTMLElement);
    adapter.applyRenderedHtml(otherComment, "<p>other preview</p>");

    adapter.clearRenderedState(document);

    expect(editor.parentElement).toBe(document.body);
    expect(textarea.value).toBe("detached unsaved draft");
    expect(queryElement(editor, "[role='status']").textContent).toContain("更改尚未保存");
    expect(otherComment.querySelector(".annotation-markdown-rendered")).toBeNull();
    expect(queryElement(otherComment, ".content", HTMLElement).hidden).toBe(false);
    expect(commitComment).toHaveBeenCalledTimes(2);

    const closed = vi.fn();
    document.body.addEventListener("annotation-markdown-fast-editor-closed", closed, { once: true });
    canSave = true;
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await Promise.resolve();

    expect(commitComment).toHaveBeenCalledTimes(3);
    expect(closed).toHaveBeenCalledOnce();
    expect(editor.isConnected).toBe(false);
    expect(adapter.hasActiveFastEditor()).toBe(false);
    expect(queryElement(newRow, ".content").textContent).toBe("native replacement");
    expect(oldSource.textContent).toBe("old");
  });

  test("opens before Zotero marks the native content as editable", () => {
    document.body.innerHTML = `
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="false">early hook</div>
            <div class="renderer">early hook</div>
          </div>
        </div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>early hook</p>");

    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).not.toBeNull();
    expect(queryElement(document, ".content").getAttribute("contenteditable")).toBe("false");
  });

  test("grows the fast editor with its content instead of fixing its height", () => {
    document.body.innerHTML = `
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" contenteditable="false">text</div></div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>text</p>");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
    Object.defineProperty(textarea, "scrollHeight", { configurable: true, value: 120 });

    textarea.dispatchEvent(new InputEvent("input", { bubbles: true, data: "more" }));

    expect(textarea.style.height).toBe("120px");
  });

  test("does not shrink-remeasure the fast editor while text is inserted", () => {
    document.body.innerHTML = `
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" contenteditable="false">text</div></div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>text</p>");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
    textarea.style.height = "120px";
    Object.defineProperty(textarea, "scrollHeight", {
      configurable: true,
      get: () => textarea.style.height === "auto" ? 60 : 120
    });

    textarea.value += " more";
    textarea.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      data: " more",
      inputType: "insertText"
    }));

    expect(textarea.style.height).toBe("120px");
  });

  test("remeasures the fast editor when text is deleted", () => {
    document.body.innerHTML = `
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" contenteditable="false">long text</div></div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    adapter.applyRenderedHtml(comment, "<p>long text</p>");
    queryElement(comment, ".annotation-markdown-rendered")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    const textarea = queryElement(comment, "textarea", HTMLTextAreaElement);
    textarea.style.height = "120px";
    Object.defineProperty(textarea, "scrollHeight", {
      configurable: true,
      get: () => textarea.style.height === "auto" ? 60 : 120
    });

    textarea.value = "short";
    textarea.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      inputType: "deleteContentBackward"
    }));

    expect(textarea.style.height).toBe("60px");
  });

  test("restores a fast editor pushed to the bottom after a large paste", () => {
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const callbacks: Array<(FrameRequestCallback)> = [];
    window.requestAnimationFrame = (callback) => {
      callbacks.push(callback);
      return callbacks.length;
    };
    document.body.innerHTML = `
      <div id="annotationsView" style="height: 200px; overflow-y: auto">
        <div data-sidebar-annotation-id="a1" class="annotation selected">
          <div class="comment"><div class="content" contenteditable="false">text</div></div>
        </div>
      </div>
    `;
    const scroller = queryElement(document, "#annotationsView");
    Object.defineProperties(scroller, {
      clientHeight: { configurable: true, value: 200 },
      scrollHeight: { configurable: true, value: 2000 }
    });
    scroller.scrollTop = 420;
    scroller.scrollLeft = 0;
    scroller.getBoundingClientRect = () => ({
      top: 0,
      bottom: 200,
      left: 0,
      right: 200,
      width: 200,
      height: 200,
      x: 0,
      y: 0,
      toJSON: () => ({})
    });
    scroller.scrollTo = vi.fn(({ top, left }) => {
      scroller.scrollTop = top;
      scroller.scrollLeft = left;
    });
    const row = queryElement(document, ".annotation");
    row.getBoundingClientRect = () => {
      const top = 480 - scroller.scrollTop;
      return {
        top,
        bottom: top + 60,
        left: 0,
        right: 200,
        width: 200,
        height: 60,
        x: 0,
        y: top,
        toJSON: () => ({})
      };
    };
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });

    try {
      adapter.tryShowFastEditorForTarget(document.querySelector(".content"));
      requireValue(callbacks.shift())(0);
      requireValue(callbacks.shift())(16);
      vi.mocked(scroller.scrollTo).mockClear();
      const textarea = queryElement(document, "textarea", HTMLTextAreaElement);
      textarea.style.height = "40px";
      Object.defineProperty(textarea, "scrollHeight", {
        configurable: true,
        value: 300
      });
      textarea.getBoundingClientRect = () => {
        const top = 510 - scroller.scrollTop;
        const height = Number.parseFloat(textarea.style.height);
        return {
          top,
          bottom: top + height,
          left: 0,
          right: 200,
          width: 200,
          height,
          x: 0,
          y: top,
          toJSON: () => ({})
        };
      };

      textarea.value += "\n".repeat(40);
      textarea.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        data: "\n".repeat(40),
        inputType: "insertFromPaste"
      }));
      // Simulate the host/layout anchoring that moves an editor from the middle
      // of the viewport to the bottom after its height changes.
      scroller.scrollTop = 340;
      requireValue(callbacks.shift())(32);
      requireValue(callbacks.shift())(48);

      expect(textarea.style.height).toBe("300px");
      expect(scroller.scrollTo).toHaveBeenLastCalledWith({
        behavior: "instant",
        left: 0,
        top: 420
      });
      expect(scroller.scrollTop).toBe(420);
    } finally {
      adapter.clearRenderedState(document);
      window.requestAnimationFrame = originalRequestAnimationFrame;
    }
  });

  test("keeps a visible sidebar annotation fixed when direct editing changes its layout", () => {
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const callbacks: Array<(FrameRequestCallback)> = [];
    window.requestAnimationFrame = (callback) => {
      callbacks.push(callback);
      return callbacks.length;
    };
    document.body.innerHTML = `
      <div id="annotationsView" style="height: 200px; overflow-y: auto">
        <div id="annotations" style="height: 100px; overflow-y: hidden">
          <div data-sidebar-annotation-id="a1" class="annotation selected">
            <div class="comment">
              <div class="expandable-editor">
                <div class="content" contenteditable="false">a long comment</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    const scroller = queryElement(document, "#annotationsView");
    Object.defineProperties(scroller, {
      clientHeight: { configurable: true, value: 200 },
      scrollHeight: { configurable: true, value: 2000 }
    });
    scroller.scrollTop = 420;
    scroller.scrollLeft = 0;
    scroller.scrollTo = vi.fn(({ top, left }) => {
      scroller.scrollTop = top;
      scroller.scrollLeft = left;
    });
    const hiddenWrapper = queryElement(document, "#annotations");
    Object.defineProperties(hiddenWrapper, {
      clientHeight: { configurable: true, value: 100 },
      scrollHeight: { configurable: true, value: 2000 }
    });
    hiddenWrapper.scrollTo = vi.fn(({ top, left }) => {
      hiddenWrapper.scrollTop = top;
      hiddenWrapper.scrollLeft = left;
    });
    const row = queryElement(document, ".annotation");
    let rowTop = -40;
    row.getBoundingClientRect = () => ({
      top: rowTop,
      bottom: rowTop + 60,
      left: 0,
      right: 200,
      width: 200,
      height: 60,
      x: 0,
      y: rowTop,
      toJSON: () => ({})
    });
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });

    try {
      adapter.tryShowFastEditorForTarget(document.querySelector(".content"));
      requireValue(callbacks.shift())(0);
      // In a heavy sidebar, native focus/layout anchoring can move the row one
      // frame after the fast editor itself has finished layout.
      rowTop = -120;
      scroller.scrollTop = 500;
      requireValue(callbacks.shift())(16);

      expect(scroller.scrollTo).toHaveBeenCalledWith({
        behavior: "instant",
        left: 0,
        top: 420
      });
      expect(scroller.scrollTop).toBe(420);
    } finally {
      adapter.clearRenderedState(document);
      window.requestAnimationFrame = originalRequestAnimationFrame;
    }
  });

  test("does not block Zotero from locating an offscreen annotation", () => {
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    const callbacks: Array<(FrameRequestCallback)> = [];
    window.requestAnimationFrame = (callback) => {
      callbacks.push(callback);
      return callbacks.length;
    };
    document.body.innerHTML = `
      <div id="annotationsView" style="height: 200px; overflow-y: auto">
        <div data-sidebar-annotation-id="a1" class="annotation selected">
          <div class="comment"><div class="content" contenteditable="true">offscreen</div></div>
        </div>
      </div>
    `;
    const scroller = queryElement(document, "#annotationsView");
    Object.defineProperties(scroller, {
      clientHeight: { configurable: true, value: 200 },
      scrollHeight: { configurable: true, value: 2000 }
    });
    scroller.scrollTo = vi.fn();
    const row = queryElement(document, ".annotation");
    row.getBoundingClientRect = () => ({
      top: 500,
      bottom: 560,
      left: 0,
      right: 200,
      width: 200,
      height: 60,
      x: 0,
      y: 500,
      toJSON: () => ({})
    });
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });

    try {
      adapter.tryShowFastEditorForAnnotationID("a1");
      requireValue(callbacks.shift())(0);

      expect(scroller.scrollTo).not.toHaveBeenCalled();
    } finally {
      adapter.clearRenderedState(document);
      window.requestAnimationFrame = originalRequestAnimationFrame;
    }
  });

  test("finds candidate annotation comment display nodes", () => {
    document.body.innerHTML = `
      <div id="root">
        <div data-annotation-id="a1"><div class="comment">**bold**</div></div>
        <div data-annotation-id="a2"><div class="annotation-comment">plain</div></div>
        <div data-annotation-id="a3"><div data-annotation-comment>third</div></div>
        <div class="comment">outside annotation</div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });

    const nodes = adapter.findCommentNodes(document.querySelector("#root"));

    expect(nodes).toHaveLength(3);
    expect(nodes.map((node) => node.textContent)).toEqual(["**bold**", "plain", "third"]);
  });

  test("finds Zotero 9 reader annotation comment nodes without matching internal renderers", () => {
    document.body.innerHTML = `
      <div class="annotations">
        <div class="annotation">
          <div class="preview expanded0">
            <div class="comment">
              <div class="expandable-editor">
                <div class="editor-view">
                  <div class="editor read-only">
                    <div class="content">**bold**</div>
                    <div class="renderer"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });

    const nodes = adapter.findCommentNodes(document.body);

    expect(nodes).toHaveLength(1);
    expect(nodes[0].className).toBe("comment");
    expect(adapter.getSourceText(nodes[0])).toBe("**bold**");
  });

  test("skips editable nodes and nodes inside active editors", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1"><textarea class="comment">editing</textarea></div>
      <div data-annotation-id="a2"><div class="comment" contenteditable="true">editing</div></div>
      <div data-annotation-id="a3"><div class="comment"><input value="editing"></div></div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });

    expect(adapter.findCommentNodes(document.body)).toHaveLength(0);
  });

  test("renders a selected Zotero comment whose dormant editor has no focus", () => {
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment">
          <div class="expandable-editor">
            <div class="content" contenteditable="true">**selected**</div>
          </div>
        </div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });
    const content = queryElement(document, ".content", HTMLElement);

    expect(adapter.findCommentNodes(document.body)).toEqual([document.querySelector(".comment")]);

    content.focus();

    expect(adapter.findCommentNodes(document.body)).toHaveLength(0);
  });

  test("skips Zotero native note editor comments even when nested inside annotation UI", () => {
    document.body.innerHTML = `
      <div class="annotation selected">
        <div class="note-editor">
          <div class="comment">
            <div class="ProseMirror content" contenteditable="true">native note text</div>
          </div>
        </div>
        <div class="comment"><div class="content">**annotation**</div></div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });

    const nodes = adapter.findCommentNodes(document.body);

    expect(nodes).toHaveLength(1);
    expect(adapter.getSourceText(nodes[0])).toBe("**annotation**");
  });

  test("does not treat Zotero native note editor targets as annotation comment editors", () => {
    document.body.innerHTML = `
      <div class="annotation selected">
        <div class="note-editor">
          <div class="comment">
            <div class="ProseMirror content" contenteditable="true">native note text</div>
          </div>
        </div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });

    expect(adapter.getCommentNodeForTarget(document.querySelector(".ProseMirror"))).toBeNull();
    expect(adapter.isCommentEditorTarget(document.querySelector(".ProseMirror"))).toBe(false);
  });

  test("counts skipped native note editor comments for diagnostics", () => {
    document.body.innerHTML = `
      <div class="annotation selected">
        <div class="note-editor"><div class="comment">native note</div></div>
        <div class="comment">annotation comment</div>
      </div>
    `;
    const adapter = createAnnotationSidebarAdapter({ document });

    expect(adapter.countNativeNoteEditorComments(document.body)).toBe(1);
  });

  test("marks rendered nodes and keeps the original source text", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment"><div class="content">**bold**</div></div></div>`;
    const node = queryElement(document, ".comment", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");

    expect(adapter.isRendered(node)).toBe(true);
    expect(adapter.getSourceText(node)).toBe("**bold**");
    expect(node.querySelector(".content")?.textContent).toBe("**bold**");
    expect(node.querySelector(".annotation-markdown-rendered")?.innerHTML).toBe("<p><strong>bold</strong></p>");
  });

  test("reads source from nested content without Zotero editor toolbar text", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1">
        <div class="comment">
          <div class="editor-shell">
            <div class="toolbar"><button>B</button><button>I</button><button>X2</button><button>X2</button><button>Tx</button></div>
            <div class="content"># 你好呀<br>## 为什么呢?</div>
          </div>
        </div>
      </div>
    `;
    const node = requireElement(document.querySelector(".comment"), HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    expect(adapter.getSourceText(node)).toBe("# 你好呀\n## 为什么呢?");
  });

  test("hides nested source content when rendered preview is shown", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1">
        <div class="comment">
          <div class="editor-shell">
            <div class="toolbar"><button>B</button><button>I</button><button>X2</button><button>X2</button><button>Tx</button></div>
            <div class="content"># 你好呀<br>## 为什么呢?</div>
          </div>
        </div>
      </div>
    `;
    const node = queryElement(document, ".comment", HTMLElement);
    const content = queryElement(document, ".content", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<h1>你好呀</h1><h2>为什么呢?</h2>");

    expect(content.hidden).toBe(true);
    expect(content.style.display).toBe("none");
    expect(content.nextElementSibling?.className).toBe("annotation-markdown-rendered");
    expect(node.querySelector(".annotation-markdown-rendered")?.innerHTML).toBe("<h1>你好呀</h1><h2>为什么呢?</h2>");
  });

  test("hides the Zotero reader editor shell when rendered preview is shown", () => {
    document.body.innerHTML = `
      <div class="annotations">
        <div class="annotation">
          <div class="preview expanded0">
            <div class="comment">
              <div class="expandable-editor">
                <div class="editor-view">
                  <div class="editor read-only">
                    <div class="content"># 不断收缩的领域<br>先给结论：**拓扑相似**。</div>
                    <div class="renderer"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    const node = queryElement(document, ".comment", HTMLElement);
    const sourceShell = queryElement(document, ".expandable-editor", HTMLElement);
    const content = queryElement(document, ".content", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<h1>不断收缩的领域</h1><p>先给结论：<strong>拓扑相似</strong>。</p>");

    expect(adapter.getSourceText(node)).toBe("# 不断收缩的领域\n先给结论：**拓扑相似**。");
    expect(sourceShell.hidden).toBe(true);
    expect(sourceShell.style.display).toBe("none");
    expect(content.hidden).toBe(false);
    expect(sourceShell.nextElementSibling?.className).toBe("annotation-markdown-rendered");
    expect(node.querySelector(".annotation-markdown-rendered")?.innerHTML)
      .toBe("<h1>不断收缩的领域</h1><p>先给结论：<strong>拓扑相似</strong>。</p>");
  });

  test("does not overwrite original source text when rendering twice", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment"><div class="content">**bold**</div></div></div>`;
    const node = queryElement(document, ".comment", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
    adapter.applyRenderedHtml(node, "<p><strong>changed</strong></p>");

    expect(adapter.getSourceText(node)).toBe("**bold**");
    expect(node.querySelector(".annotation-markdown-rendered")?.innerHTML).toBe("<p><strong>changed</strong></p>");
  });

  test("releases complex rendered DOM into a lightweight source placeholder", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment"><div class="content">**bold** and $x$</div></div></div>`;
    const node = queryElement(document, ".comment", HTMLElement);
    const content = queryElement(document, ".content", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<p><strong>bold</strong> and <span class='katex'><span>math</span></span></p>");
    adapter.releaseRenderedHtml(node);

    const placeholder = node.querySelector("[data-annotation-markdown-preview='true']");
    expect(adapter.isRendered(node)).toBe(false);
    expect(placeholder?.getAttribute("data-annotation-markdown-placeholder")).toBe("true");
    expect(placeholder?.textContent).toBe("**bold** and $x$");
    expect(placeholder?.querySelector(".katex")).toBeNull();
    expect(content.hidden).toBe(true);

    adapter.applyRenderedHtml(node, "<p><strong>bold</strong> and <span class='katex'>math</span></p>");

    expect(adapter.isRendered(node)).toBe(true);
    expect(placeholder?.hasAttribute("data-annotation-markdown-placeholder")).toBe(false);
    expect(placeholder?.querySelector(".katex")?.textContent).toBe("math");
  });

  test("temporarily detaches and restores the exact rendered preview DOM", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment"><div class="content">**bold** and $x$</div></div></div>`;
    const node = queryElement(document, ".comment", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<p><strong>bold</strong> and <span class='katex'><span>math</span></span></p>");
    const preview = queryElement(node, "[data-annotation-markdown-preview='true']");
    const mathNode = preview.querySelector(".katex");

    const suspendedPreview = adapter.suspendRenderedDom(node);

    expect(suspendedPreview).toBe(preview);
    expect(preview.isConnected).toBe(false);
    expect(adapter.isRendered(node)).toBe(false);
    expect(node.querySelector("[data-annotation-markdown-placeholder='true']")?.textContent)
      .toBe("**bold** and $x$");

    expect(adapter.restoreSuspendedRenderedDom(node, suspendedPreview)).toBe(true);
    expect(node.querySelector("[data-annotation-markdown-preview='true']")).toBe(preview);
    expect(preview.querySelector(".katex")).toBe(mathNode);
    expect(adapter.isRendered(node)).toBe(true);
  });

  test("restores original source text", () => {
    document.body.innerHTML = `<div data-annotation-id="a1"><div class="comment"><div class="content">**bold**</div></div></div>`;
    const node = queryElement(document, ".comment", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
    adapter.restoreSourceText(node);

    expect(adapter.isRendered(node)).toBe(false);
    expect(node.querySelector(".content")?.textContent).toBe("**bold**");
    expect(document.querySelector(".annotation-markdown-rendered")).toBeNull();
  });

  test("preserves native source DOM structure when restoring editing", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1">
        <div class="comment">
          <div class="content" tabindex="0"># Title<br>line 2<br><br>- item</div>
        </div>
      </div>
    `;
    const node = queryElement(document, ".comment", HTMLElement);
    const content = queryElement(document, ".content", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<h1>Title</h1><p>line 2</p><ul><li>item</li></ul>");
    adapter.restoreSourceDomForEditing(node);

    expect(adapter.isRendered(node)).toBe(false);
    expect(node.hasAttribute("data-annotation-markdown-source")).toBe(false);
    expect(node.querySelector(".annotation-markdown-rendered")).toBeNull();
    expect(content.hidden).toBe(false);
    expect(content.textContent).toBe("# Titleline 2- item");
    expect(content.innerHTML).toBe("# Title<br>line 2<br><br>- item");
    expect(content.style.whiteSpace).toBe("");
  });

  test("clears stale preview markers left by a previous plugin instance", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1">
        <div class="comment annotation-markdown-editing" data-annotation-markdown-rendered="true" data-annotation-markdown-source="**old**" data-annotation-markdown-suppress-until="9999999999999">
          <div class="content" hidden>**new**</div>
          <div class="annotation-markdown-rendered"><p>old</p></div>
        </div>
      </div>
    `;
    const node = queryElement(document, ".comment");
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.clearRenderedState(document.body);

    expect(node.classList.contains("annotation-markdown-editing")).toBe(false);
    expect(node.hasAttribute("data-annotation-markdown-rendered")).toBe(false);
    expect(node.hasAttribute("data-annotation-markdown-source")).toBe(false);
    expect(node.hasAttribute("data-annotation-markdown-suppress-until")).toBe(false);
    expect(queryElement(node, ".content", HTMLElement)?.hidden).toBe(false);
    expect(node.querySelector(".annotation-markdown-rendered")).toBeNull();
  });

  test("preview click on an unselected annotation lets Zotero select the row first", () => {
    document.body.innerHTML = `<div data-annotation-id="a1" class="annotation"><div class="comment"><div class="content" tabindex="0">**bold**</div></div></div>`;
    const node = queryElement(document, ".comment", HTMLElement);
    const content = queryElement(node, ".content", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
    queryElement(node, ".annotation-markdown-rendered").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    expect(node.classList.contains("annotation-markdown-editing")).toBe(false);
    expect(document.activeElement).not.toBe(content);
    expect(content.hidden).toBe(true);
    expect(queryElement(node, ".annotation-markdown-rendered", HTMLElement)?.hidden).toBe(false);
  });

  test("preview click on a selected annotation focuses source on the next frame", () => {
    const requestAnimationFrame = globalThis.requestAnimationFrame;
    const callbacks: Array<(FrameRequestCallback)> = [];
    globalThis.requestAnimationFrame = (callback) => {
      callbacks.push(callback);
      return callbacks.length;
    };

    try {
      document.body.innerHTML = `<div data-annotation-id="a1" class="annotation selected"><div class="comment"><div class="content" tabindex="0">**bold**</div></div></div>`;
      const node = queryElement(document, ".comment", HTMLElement);
      const content = node.querySelector(".content");
      const adapter = createAnnotationSidebarAdapter({ document });

      adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
      queryElement(node, ".annotation-markdown-rendered").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

      expect(node.classList.contains("annotation-markdown-editing")).toBe(true);
      expect(document.activeElement).not.toBe(content);
      expect(queryElement(node, ".annotation-markdown-rendered", HTMLElement)?.hidden).toBe(true);
      expect(queryElement(node, ".annotation-markdown-rendered", HTMLElement)?.style.display).toBe("none");
      expect(callbacks).toHaveLength(1);

      callbacks[0](0);

      expect(document.activeElement).toBe(content);
    } finally {
      globalThis.requestAnimationFrame = requestAnimationFrame;
    }
  });

  test("first click on a link opens it without selecting or editing the annotation", () => {
    const url = "zotero://open/library/items/9X3PTDDP?annotation=NXKFRI46";
    document.body.innerHTML = `<div data-annotation-id="a1" class="annotation"><div class="comment"><div class="content" tabindex="0">${url}</div></div></div>`;
    const row = queryElement(document, ".annotation");
    const node = queryElement(document, ".comment", HTMLElement);
    const content = queryElement(node, ".content", HTMLElement);
    const openLink = vi.fn();
    const hostPointerDown = vi.fn(() => {
      row.classList.add("selected");
      adapter.showSourceForEditing(node);
    });
    const hostMouseDown = vi.fn();
    const hostClick = vi.fn();
    row.addEventListener("pointerdown", hostPointerDown);
    row.addEventListener("mousedown", hostMouseDown);
    row.addEventListener("click", hostClick);
    const adapter = createAnnotationSidebarAdapter({
      document,
      openLink,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });

    adapter.applyRenderedHtml(node, `<p><a href="${url}">${url}</a></p>`);
    const link = queryElement(node, ".annotation-markdown-rendered a", HTMLAnchorElement);
    const pointerDown = new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0
    });
    const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, detail: 1 });

    expect(link.dispatchEvent(pointerDown)).toBe(true);
    expect(hostPointerDown).not.toHaveBeenCalled();
    expect(link.dispatchEvent(mouseDown)).toBe(false);
    expect(hostMouseDown).not.toHaveBeenCalled();
    expect(openLink).toHaveBeenCalledOnce();
    expect(openLink).toHaveBeenCalledWith(url);
    expect(link.dispatchEvent(click)).toBe(false);
    expect(hostClick).not.toHaveBeenCalled();
    expect(openLink).toHaveBeenCalledOnce();

    expect(link.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0
    }))).toBe(true);
    expect(link.dispatchEvent(new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
      button: 0
    }))).toBe(false);
    expect(link.dispatchEvent(new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
      detail: 1
    }))).toBe(false);

    expect(hostPointerDown).not.toHaveBeenCalled();
    expect(hostMouseDown).not.toHaveBeenCalled();
    expect(hostClick).not.toHaveBeenCalled();
    expect(openLink).toHaveBeenCalledTimes(2);
    expect(node.classList.contains("annotation-markdown-editing")).toBe(false);
    expect(node.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
    expect(content.hidden).toBe(true);
    expect(queryElement(node, ".annotation-markdown-rendered", HTMLElement)?.hidden).toBe(false);
  });

  test("preview click on a selected Zotero reader comment restores the editor shell", () => {
    const requestAnimationFrame = globalThis.requestAnimationFrame;
    const callbacks: Array<(FrameRequestCallback)> = [];
    globalThis.requestAnimationFrame = (callback) => {
      callbacks.push(callback);
      return callbacks.length;
    };

    try {
      document.body.innerHTML = `
        <div class="annotation selected">
          <div class="preview expanded1">
            <div class="comment">
              <div class="expandable-editor">
                <div class="editor-view">
                  <div class="editor read-only">
                    <div class="content" tabindex="0">**bold**</div>
                    <div class="renderer"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
      const node = queryElement(document, ".comment", HTMLElement);
      const sourceShell = queryElement(document, ".expandable-editor", HTMLElement);
      const content = document.querySelector(".content");
      const adapter = createAnnotationSidebarAdapter({ document });

      adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
      queryElement(node, ".annotation-markdown-rendered").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

      expect(node.classList.contains("annotation-markdown-editing")).toBe(true);
      expect(sourceShell.hidden).toBe(false);
      expect(sourceShell.style.display).toBe("");
      expect(queryElement(node, ".annotation-markdown-rendered", HTMLElement)?.hidden).toBe(true);
      expect(callbacks).toHaveLength(1);

      callbacks[0](0);

      expect(document.activeElement).toBe(content);
    } finally {
      globalThis.requestAnimationFrame = requestAnimationFrame;
    }
  });

  test("renders a popup and opens the fast editor at the preview height", () => {
    const requestAnimationFrame = globalThis.requestAnimationFrame;
    const callbacks: Array<(FrameRequestCallback)> = [];
    globalThis.requestAnimationFrame = (callback) => {
      callbacks.push(callback);
      return callbacks.length;
    };

    try {
      document.body.innerHTML = `
        <div class="annotation-popup">
          <div class="preview">
            <div class="comment">
              <div class="editor">
                <div class="editor-toolbar"><button>Bold</button></div>
                <div id="ABC12345" class="content" contenteditable="true" tabindex="-1">**bold**</div>
                <div class="renderer"></div>
              </div>
            </div>
          </div>
        </div>
      `;
      const node = queryElement(document, ".comment", HTMLElement);
      const editor = queryElement(node, ".editor", HTMLElement);
      const content = queryElement(node, ".content");
      const commitComment = vi.fn(() => true);
      const adapter = createAnnotationSidebarAdapter({
        document,
        isFastEditorEnabled: () => true,
        commitComment
      });

      expect(adapter.findCommentNodes()).toEqual([node]);
      adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
      const preview = queryElement(node, ".annotation-markdown-rendered", HTMLElement);
      expect(editor.hidden).toBe(true);
      expect(editor.style.display).toBe("none");
      expect(preview.previousElementSibling).toBe(editor);
      expect(content.textContent).toBe("**bold**");

      Object.defineProperties(preview, {
        clientWidth: { configurable: true, value: 500 },
        offsetWidth: { configurable: true, value: 500 },
        clientHeight: { configurable: true, value: 200 },
        offsetHeight: { configurable: true, value: 200 },
        scrollWidth: { configurable: true, value: 500 },
        scrollHeight: { configurable: true, value: 600 }
      });
      preview.getBoundingClientRect = () => (fixtureRect({
        x: 0, y: 0, left: 0, top: 0, right: 500, bottom: 200, width: 500, height: 200
      }));
      preview.dispatchEvent(new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 495,
        clientY: 100,
        pointerType: "mouse"
      }));
      preview.dispatchEvent(new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 495,
        clientY: 100
      }));

      expect(node.classList.contains("annotation-markdown-editing")).toBe(false);
      expect(editor.hidden).toBe(true);
      expect(preview.hidden).toBe(false);

      preview.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

      expect(node.classList.contains("annotation-markdown-editing")).toBe(true);
      expect(editor.hidden).toBe(true);
      expect(editor.style.display).toBe("none");
      expect(preview.hidden).toBe(true);
      expect(node.style.getPropertyValue("--annotation-markdown-popup-editor-height")).toBe("200px");
      const fastEditor = queryElement(node, "[data-annotation-markdown-fast-editor='true']", HTMLElement);
      const textarea = queryElement(fastEditor, "textarea", HTMLTextAreaElement);
      expect(textarea.value).toBe("**bold**");
      expect(commitComment).not.toHaveBeenCalled();
      callbacks[0](0);
      expect(document.activeElement).toBe(textarea);
      expect(content.textContent).toBe("**bold**");
      expect(adapter.isRendered(node)).toBe(true);

      textarea.value = "**changed**";
      textarea.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        inputType: "insertText"
      }));
      expect(commitComment).not.toHaveBeenCalled();

      textarea.dispatchEvent(new FocusEvent("blur"));
      expect(commitComment).toHaveBeenCalledOnce();
      expect(commitComment).toHaveBeenCalledWith("ABC12345", "**changed**");
      expect(node.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();

      const foreignPreview = document.createElement("div");
      foreignPreview.className = "wv-md-preview";
      node.append(foreignPreview);
      adapter.clearRenderedState();
      expect(editor.hidden).toBe(false);
      expect(editor.style.display).toBe("");
      expect(node.querySelector(".annotation-markdown-rendered")).toBeNull();
      expect(node.querySelector(".wv-md-preview")).toBe(foreignPreview);
      expect(node.classList.contains("annotation-markdown-editing")).toBe(false);
      expect(node.style.getPropertyValue("--annotation-markdown-popup-editor-height")).toBe("");
    } finally {
      globalThis.requestAnimationFrame = requestAnimationFrame;
    }
  });

  test("reads live popup source when Zotero reuses the rendered popup DOM", () => {
    document.body.innerHTML = `
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="ABC12345" class="content" contenteditable="true">**old**</div>
          <div class="renderer"></div>
        </div>
      </div></div></div>
    `;
    const node = queryElement(document, ".comment", HTMLElement);
    const content = queryElement(node, ".content");
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<p><strong>old</strong></p>");
    expect(node.getAttribute("data-annotation-markdown-source")).toBe("**old**");

    content.id = "DEF67890";
    content.textContent = "**new**";

    expect(adapter.getSourceText(node)).toBe("**new**");
  });

  test("makes comments renderable again after focus leaves even if focusout was missed", () => {
    document.body.innerHTML = `
      <button id="outside">outside</button>
      <div data-annotation-id="a1"><div class="comment"><div class="content" tabindex="0">**bold**</div></div></div>
    `;
    const node = queryElement(document, ".comment", HTMLElement);
    const content = queryElement(node, ".content");
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
    queryElement(node, ".annotation-markdown-rendered").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    content.textContent = "**changed**";
    queryElement(document, "#outside", HTMLElement).focus();
    node.classList.add("annotation-markdown-editing");
    node.setAttribute("data-annotation-markdown-suppress-until", String(Date.now() + 1000));
    node.setAttribute("data-annotation-markdown-source", "**bold**");
    const nodes = adapter.findCommentNodes(document.body);

    expect(nodes).toEqual([node]);
    expect(node.classList.contains("annotation-markdown-editing")).toBe(false);
    expect(adapter.getSourceText(node)).toBe("**changed**");
  });

  test("keeps Zotero's native popup editor when the fast editor is disabled", () => {
    document.body.innerHTML = `
      <div class="annotation-popup"><div class="preview"><div class="comment">
        <div class="editor">
          <div id="ABC12345" class="content" contenteditable="true">**old**</div>
          <div class="renderer"></div>
        </div>
      </div></div></div>
    `;
    const commitComment = vi.fn(() => true);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => false,
      commitComment
    });
    const comment = queryElement(document, ".comment", HTMLElement);
    const nativeEditor = queryElement(comment, ".editor", HTMLElement);

    adapter.applyRenderedHtml(comment, "<p><strong>old</strong></p>");
    queryElement(comment, "[data-annotation-markdown-preview='true']")
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    expect(nativeEditor.hidden).toBe(false);
    expect(nativeEditor.style.display).toBe("");
    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();
    expect(commitComment).not.toHaveBeenCalled();
  });

  test("does not re-render while focus remains inside the comment content", () => {
    document.body.innerHTML = `
      <div data-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content" tabindex="0">**bold**</div></div>
      </div>
    `;
    const node = queryElement(document, ".comment", HTMLElement);
    const content = queryElement(node, ".content", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({ document });

    adapter.applyRenderedHtml(node, "<p><strong>bold</strong></p>");
    queryElement(node, ".annotation-markdown-rendered").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    content.focus();

    expect(adapter.findCommentNodes(document.body)).toHaveLength(0);
    expect(node.classList.contains("annotation-markdown-editing")).toBe(true);
    expect(queryElement(node, ".annotation-markdown-rendered", HTMLElement)?.hidden).toBe(true);
    expect(queryElement(node, ".annotation-markdown-rendered", HTMLElement)?.style.display).toBe("none");
  });

  test("treats floating outline controls as navigation instead of editing entry", () => {
    document.body.innerHTML = `
      <div data-sidebar-annotation-id="a1" class="annotation selected">
        <div class="comment"><div class="content"># One</div></div>
      </div>
    `;
    const comment = queryElement(document, ".comment", HTMLElement);
    const adapter = createAnnotationSidebarAdapter({
      document,
      isFastEditorEnabled: () => true,
      commitComment: vi.fn(() => true)
    });
    adapter.applyRenderedHtml(comment, "<h1>One</h1><h2>Two</h2>");
    const outline = document.createElement("nav");
    outline.setAttribute("data-annotation-markdown-outline", "true");
    const button = document.createElement("button");
    outline.append(button);
    comment.prepend(outline);

    expect(adapter.isOutlineTarget(button)).toBe(true);
    expect(adapter.tryShowFastEditorForTarget(button)).toBe(false);
    expect(comment.querySelector("[data-annotation-markdown-fast-editor='true']")).toBeNull();

    adapter.clearRenderedState(document.body);
    expect(document.querySelector("[data-annotation-markdown-outline='true']")).toBeNull();
  });
});
