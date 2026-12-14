import { expect, test } from '@playwright/test';

test('renders supplied Markdown as a read-only document', /** Checks formatting and the absence of editor UI or storage writes. */ async ({ page }) => {
  const markdown = '# Reader\n\nSome **bold** and *italic* text.\n\n- [x] Done\n\n> A quote\n\n[Example](https://example.com)\n\n| Name | Value |\n| --- | --- |\n| One | Two |\n\n```typescript\nconst answer = 42;\n```';
  await page.goto(`/Editor/Viewer?markdown=${encodeURIComponent(markdown)}`);
  const viewer = page.getByRole('region', { name: 'Markdown document' });
  await expect(viewer.getByRole('heading', { name: 'Reader' })).toBeVisible();
  await expect(viewer.locator('strong')).toHaveText('bold');
  await expect(viewer.locator('em')).toHaveText('italic');
  await expect(viewer.locator('blockquote')).toHaveText('A quote');
  await expect(viewer.getByRole('cell', { name: 'Two', exact: true })).toBeVisible();
  await expect(viewer.locator('pre code')).toContainText('const answer = 42;');
  await expect(viewer.locator('.hljs-keyword')).toHaveCount(1);
  await expect(viewer.getByRole('checkbox')).toBeDisabled();
  await expect(viewer.getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.locator('textarea, [contenteditable], [data-markdown-editor], [role="toolbar"]')).toHaveCount(0);
  expect(await page.evaluate(/** Reads browser storage after opening the viewer. */ () => localStorage.length)).toBe(0);
});

test('sanitizes Markdown and safely transports Razor model text', /** Rejects executable markup, editable HTML, and textarea breakout. */ async ({ page }) => {
  const markdown = '# Safe\n\n</textarea><script>window.viewerUnsafe = true</script>\n\n<img src="missing" onerror="window.viewerUnsafe = true">\n\n[Unsafe](javascript:alert(1))\n\n<div contenteditable="true">Read only</div>\n\n<input value="Locked"><button>Locked</button><textarea>Locked</textarea>';
  await page.goto(`/Editor/Viewer?markdown=${encodeURIComponent(markdown)}`);
  const viewer = page.locator('[data-markdown-viewer]');
  await expect(viewer.getByRole('heading', { name: 'Safe' })).toBeVisible();
  await expect(viewer.locator('script, [onerror], [contenteditable], a[href^="javascript:"]')).toHaveCount(0);
  await expect(viewer.locator('input')).toBeDisabled();
  await expect(viewer.locator('button')).toBeDisabled();
  await expect(viewer.locator('textarea')).toBeDisabled();
  expect(await page.evaluate(/** Checks whether an injected script executed. */ () => 'viewerUnsafe' in window)).toBe(false);
});

test('loads the documentation sample by default in Debug', /** Verifies the controller reads and formats the sample document. */ async ({ page }) => {
  await page.goto('/Editor/Viewer');
  const viewer = page.getByRole('region', { name: 'Markdown document' });
  await expect(viewer.getByRole('heading', { name: 'Markdown viewer sample', exact: true })).toBeVisible();
  await expect(viewer.getByRole('img', { name: 'Mountain landscape', exact: true })).toHaveJSProperty('naturalWidth', 1200);
  await expect(viewer.getByRole('table')).toBeVisible();
  await expect(viewer.locator('pre code')).toHaveCount(3);
  await expect(viewer.getByRole('checkbox').first()).toBeDisabled();
});

test('handles explicitly empty content without recovering an editor draft', /** Verifies an empty query overrides the Debug sample and produces the empty state. */ async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Markdown content' }).fill('# Private draft');
  await page.goto('/Editor/Viewer?markdown=');
  const viewer = page.locator('[data-markdown-viewer]');
  await expect(viewer).toHaveClass(/editor__preview--empty/);
  await expect(viewer).toBeEmpty();
});

test('embeds independent viewers and preserves repeated initialization', /** Mounts multiple partials in fixed containers alongside an editor. */ async ({ page }) => {
  await page.goto('/');
  const response = await page.request.get(`/Editor/Viewer?markdown=${encodeURIComponent('# Embedded\n\nOriginal content\n\n![Landscape](/images/viewer-sample.svg)')}`);
  await page.evaluate(/** Inserts two partials and initializes them through the exported API. */ async (markup) => {
    const parsed = new DOMParser().parseFromString(markup, 'text/html');
    const partial = parsed.querySelector<HTMLElement>('.markdown-viewer')!;
    for (let index = 0; index < 2; index++) {
      const host = document.createElement('section');
      host.style.cssText = 'width: 320px; height: 240px;';
      host.append(partial.cloneNode(true));
      document.body.append(host);
    }
    const bundle = '/js/viewer.js';
    const api = await import(bundle);
    api.initializeMarkdownViewers(document.querySelectorAll<HTMLElement>('[data-markdown-viewer]')[0]);
    api.initializeMarkdownViewers();
    api.initializeMarkdownViewers();
  }, await response.text());
  await page.addStyleTag({ url: '/css/viewer.css' });
  const viewers = page.locator('[data-markdown-viewer]');
  const readerLayouts = page.locator('.markdown-viewer');
  await expect(viewers).toHaveCount(2);
  await expect(viewers.nth(0).getByRole('heading')).toHaveText('Embedded');
  await expect(viewers.nth(1).getByRole('heading')).toHaveText('Embedded');
  await expect(readerLayouts.first()).toHaveCSS('width', '320px');
  await expect(readerLayouts.first()).toHaveCSS('height', '240px');
  for (const viewer of await viewers.all()) {
    const image = viewer.getByRole('img', { name: 'Landscape', exact: true });
    await expect(image).toHaveJSProperty('naturalWidth', 1200);
    expect((await image.boundingBox())!.width).toBeLessThanOrEqual(320);
  }
  await page.getByRole('textbox', { name: 'Markdown content' }).fill('# Editor changed');
  await expect(viewers.nth(0).getByRole('heading')).toHaveText('Embedded');
  await expect(viewers.locator('script, link, [data-viewer-source]')).toHaveCount(0);

  const firstToggle = readerLayouts.first().locator('summary');
  const secondToggle = readerLayouts.last().locator('summary');
  await expect(firstToggle).toBeHidden();
  await expect(secondToggle).toBeHidden();
  for (const layout of await readerLayouts.all()) {
    await layout.evaluate(/** Widens the embedded host so its outline can be used. */ (node) => {
      node.parentElement!.style.width = '900px';
    });
  }
  const firstOutline = readerLayouts.first().getByRole('navigation', { name: 'Table of contents' });
  await firstToggle.press('Enter');
  await expect(secondToggle).toBeVisible();
  await expect(readerLayouts.last().getByRole('navigation', { name: 'Table of contents' })).toBeHidden();
  await firstOutline.getByRole('button', { name: 'Embedded' }).click();
  await expect(viewers.first().getByRole('heading')).toBeFocused();
});

test('displays Markdown images within desktop and phone reader widths', /** Verifies loaded images retain alternative text and scale without page overflow. */ async ({ page }) => {
  const markdown = '# Image reader\n\n![Mountain landscape](/images/viewer-sample.svg)';
  for (const viewport of [{ width: 1440, height: 960 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`/Editor/Viewer?markdown=${encodeURIComponent(markdown)}`);
    const viewer = page.getByRole('region', { name: 'Markdown document' });
    const image = viewer.getByRole('img', { name: 'Mountain landscape', exact: true });
    await expect(image).toBeVisible();
    await expect(image).toHaveJSProperty('naturalWidth', 1200);
    const dimensions = await image.evaluate(/** Reads image geometry and the page's horizontal extent. */ (node) => ({
      width: node.getBoundingClientRect().width,
      height: node.getBoundingClientRect().height,
      pageWidth: document.documentElement.scrollWidth,
    }));
    expect(dimensions.width).toBeLessThanOrEqual(viewport.width);
    expect(dimensions.width / dimensions.height).toBeCloseTo(2.4, 1);
    expect(dimensions.pageWidth).toBe(viewport.width);
    await page.screenshot({ path: `test-results/viewer-image-${viewport.width}.png` });
  }
});

test('fills desktop and phone containers with internal scrolling', /** Checks long documents and wide code stay within both viewport sizes. */ async ({ page }) => {
  const markdown = '# Responsive reader\n\n```text\n' + 'wide '.repeat(80) + '\n```\n\n' + 'A paragraph.\n\n'.repeat(80);
  for (const viewport of [{ width: 1440, height: 960 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`/Editor/Viewer?markdown=${encodeURIComponent(markdown)}`);
    const viewer = page.locator('[data-markdown-viewer]');
    const workspace = page.locator('.markdown-viewer');
    await expect(viewer.getByRole('heading')).toBeVisible();
    await expect(workspace).toHaveCSS('width', `${viewport.width}px`);
    await expect(workspace).toHaveCSS('height', `${viewport.height}px`);
    expect(await page.evaluate(/** Measures the page's horizontal extent. */ () => document.documentElement.scrollWidth)).toBe(viewport.width);
    expect(await viewer.evaluate(/** Checks that long content scrolls inside the document region. */ (node) => node.scrollHeight > node.clientHeight)).toBe(true);
    await page.screenshot({ path: `test-results/viewer-${viewport.width}.png` });
  }
});
