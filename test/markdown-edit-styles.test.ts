import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createDiffSurface } from '../src/DiffSurfaceController'

/**
 * jsdom has no canvas/layout engine; these shims are the same ones
 * `edit-attach.test.ts` needs for the upstream editor.
 */
beforeAll(() => {
  Object.defineProperty(CSSStyleSheet.prototype, 'replaceSync', {
    configurable: true,
    value() {},
  })
  Object.defineProperty(ShadowRoot.prototype, 'adoptedStyleSheets', {
    configurable: true,
    get() { return [] },
    set() {},
  })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
  })
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value() {
      return {
        font: '',
        measureText: (text: string) => ({ width: text.length * 8 }),
        fillText() {},
      }
    },
  })
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any
})

describe('markdown live edits', () => {
  it('keeps heading, task and emphasis styles after retokenizing an edited line', async () => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    const surface = createDiffSurface({
      kind: 'file',
      file: { name: 'tasks.md', contents: 'plain', lang: 'markdown' },
      options: {
        theme: 'github-light',
        preferredHighlighter: 'shiki-js',
        useTokenTransformer: true,
      },
    })
    await surface.mount(target)
    const editor = await surface.startEditing()

    await vi.waitFor(() => {
      expect(surface.getEditingText()).toBe('plain')
    })
    surface.applyEdits([{
      range: {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 5 },
      },
      newText: '# Heading\n\n- [x] **Done** and *verified* ~~old~~',
    }])

    const tokenStyle = (word: string) => {
      const shadow = target.querySelector('diffs-container')?.shadowRoot
      const spans = shadow?.querySelectorAll<HTMLSpanElement>('[data-line] [data-char]') ?? []
      return [...spans].find(span => span.textContent?.includes(word))?.style
    }

    await vi.waitFor(() => {
      expect(tokenStyle('old')?.color).toBeTruthy()
    }, { timeout: 5000 })

    // These are the styles that `@pierre/diffs` 1.7.2 dropped when an edit
    // retokenized a line; 1.7.3 carries the font flags into the token row.
    expect(tokenStyle('Heading')?.fontWeight).toBe('bold')
    expect(tokenStyle('x')?.textDecoration).toBe('underline')
    expect(tokenStyle('Done')?.fontWeight).toBe('bold')
    expect(tokenStyle('verified')?.fontStyle).toBe('italic')
    expect(tokenStyle('old')?.textDecoration).toBe('line-through')
    expect(editor.getText()).toContain('- [x] **Done**')
    expect(editor.getText()).toContain('~~old~~')

    surface.dispose()
  }, 20_000)
})
