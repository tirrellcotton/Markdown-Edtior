import { expect, test } from '@playwright/test';

const guide = [
  '# Trail guide',
  'A weekend route through the north ridge, with notes for the approach and the return.',
  '## Before you go',
  '- Download the route map.\n- Check the forecast.\n- Carry enough water for both days.',
  '### Equipment',
  'Pack a headlamp, a warm layer, and a water filter.',
  '## On the trail',
  'Start from the east trailhead and follow the blue markers to the ridge.',
  '### Ridge loop',
  'At the saddle, take the signed loop before descending.',
  '## Getting back',
  'Follow the creek path to the visitor center.',
].join('\n\n');

test('builds a live hierarchy from rendered headings and updates through undo', /** Covers all heading levels, skipped levels, and the empty outline. */ async ({ page }) => {
  await page.goto('/');
  const source = page.getByRole('textbox', { name: 'Markdown content' });
  await source.fill([
    '### Opening', 'Title\n=====', '## **Getting** started', '### Route',
    '#### Ridge', '##### Camps', '###### Water', '#### Notes', '## Next steps',
    '#### ![Map](/images/viewer-sample.svg)', '<h3 hidden>Hidden heading</h3>',
    '<h3><span hidden>Hidden text</span>&lt;Draft&gt;</h3>', '```markdown\n# Code sample\n```',
  ].join('\n\n'));
  const toggle = page.locator('summary').filter({ hasText: 'Table of contents' });
  const outline = page.getByRole('navigation', { name: 'Table of contents' });
  await expect(outline).toBeHidden();
  await toggle.press('Space');
  await expect(outline.getByRole('button')).toHaveText([
    'Opening', 'Title', 'Getting started', 'Route', 'Ridge', 'Camps', 'Water', 'Notes', 'Next steps', 'Map', '<Draft>',
  ]);
  await expect(outline.locator(':scope > ul > li > button')).toHaveText(['Opening', 'Title']);
  await expect(outline.locator(':scope > ul > li > ul > li > button')).toHaveText(['Getting started', 'Next steps']);
  await expect(outline.locator('li li li li li li > button')).toHaveText('Water');
  await expect(outline.locator('li').filter({ has: page.getByRole('button', { name: 'Next steps' }) }).last()
    .locator(':scope > ul > li > button')).toHaveText(['Map', '<Draft>']);

  await source.fill('A document without headings.');
  await expect(outline).toHaveText('No headings in this document.');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(outline.getByRole('button', { name: 'Water' })).toBeVisible();
  await toggle.press('Enter');
  await expect(outline).toBeHidden();
});

test('jumps to the matching repeated heading in the preview', /** Checks keyboard focus and scrolling without changing the source or URL. */ async ({ page }) => {
  const markdown = '# Start\n\n## Details\n\n' + 'A paragraph.\n\n'.repeat(65) + '## Details\n\nEnd of document.';
  await page.goto('/');
  const source = page.getByRole('textbox', { name: 'Markdown content' });
  await source.fill(markdown);
  await page.locator('summary').filter({ hasText: 'Table of contents' }).press('Enter');
  const preview = page.getByRole('region', { name: 'Rendered Markdown preview' });
  const repeatedHeading = preview.getByRole('heading', { name: 'Details' }).nth(1);
  await expect(repeatedHeading).not.toBeInViewport();
  const url = page.url();
  const outline = page.getByRole('navigation', { name: 'Table of contents' });
  await outline.getByRole('button', { name: 'Details' }).nth(1).press('Enter');
  await expect(repeatedHeading).toBeFocused();
  await expect(repeatedHeading).toBeInViewport();
  await expect(source).toHaveValue(markdown);
  expect(page.url()).toBe(url);
});

test('navigates a read-only reader without enabling embedded controls', /** Opens a heading inside an authored disclosure and keeps other controls disabled. */ async ({ page }) => {
  const markdown = '# Reader\n\n<details><summary>Appendix</summary><h2>Field notes</h2><button>Embedded</button></details>';
  await page.goto(`/Editor/Viewer?markdown=${encodeURIComponent(markdown)}`);
  const viewer = page.getByRole('region', { name: 'Markdown document' });
  await page.locator('summary').filter({ hasText: 'Table of contents' }).click();
  const outline = page.getByRole('navigation', { name: 'Table of contents' });
  await expect(viewer.getByRole('heading', { name: 'Field notes' })).toBeHidden();
  await outline.getByRole('button', { name: 'Field notes' }).click();
  await expect(viewer.getByRole('heading', { name: 'Field notes' })).toBeFocused();
  await expect(viewer.getByRole('button', { name: 'Embedded' })).toBeDisabled();
});

test('fits the editor sidebar and captures its open and collapsed states', /** Verifies the outline leaves the current editor split intact. */ async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Markdown content' }).fill(guide);
  const toggle = page.locator('summary').filter({ hasText: 'Table of contents' });
  const preview = page.getByRole('region', { name: 'Rendered Markdown preview' });
  const divider = page.getByRole('separator', { name: 'Markdown' });
  await divider.press('ArrowLeft');
  await toggle.click();
  const outline = page.getByRole('navigation', { name: 'Table of contents' });
  await expect(outline.getByRole('button')).toHaveCount(6);
  const previewBox = (await preview.boundingBox())!;
  const outlineBox = (await outline.boundingBox())!;
  expect(outlineBox.x).toBeGreaterThanOrEqual(previewBox.x + previewBox.width);
  await expect(divider).toHaveAttribute('aria-valuenow', '45');
  await page.mouse.move(5, 260);
  await page.screenshot({ path: testInfo.outputPath('editor-desktop-expanded.png') });
  await toggle.click();
  await expect(outline).toBeHidden();
  expect((await preview.boundingBox())!.width).toBeGreaterThan(previewBox.width);
  await page.screenshot({ path: testInfo.outputPath('editor-desktop-collapsed.png') });
});

test('hides the editor outline at the narrow breakpoint', /** Checks the width boundary and preserves an open outline across viewport changes. */ async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Markdown content' }).fill(guide);
  const toggle = page.locator('summary').filter({ hasText: 'Table of contents' });
  const outline = page.getByRole('navigation', { name: 'Table of contents' });
  await page.setViewportSize({ width: 821, height: 844 });
  await toggle.click();
  await expect(outline).toBeVisible();
  await page.setViewportSize({ width: 820, height: 844 });
  await expect(toggle).toBeHidden();
  await expect(outline).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  const preview = page.getByRole('region', { name: 'Rendered Markdown preview' });
  await expect(preview).toHaveCSS('width', '390px');
  await expect(preview.getByRole('heading', { name: 'Trail guide' })).toBeInViewport();
  await page.mouse.move(5, 375);
  await page.screenshot({ path: testInfo.outputPath('editor-phone.png') });
  await page.setViewportSize({ width: 821, height: 844 });
  await expect(outline.getByRole('button', { name: 'Getting back' })).toBeVisible();
});

test('shows the viewer outline on desktop and hides it on phones', /** Checks the desktop sidebar and full-size reader when the sidebar is hidden. */ async ({ page }, testInfo) => {
  const url = `/Editor/Viewer?markdown=${encodeURIComponent(guide)}`;
  const viewer = page.getByRole('region', { name: 'Markdown document' });
  const toggle = page.locator('summary').filter({ hasText: 'Table of contents' });
  const outline = page.getByRole('navigation', { name: 'Table of contents' });
  await page.goto(url);
  await toggle.click();
  await expect(outline.getByRole('button')).toHaveCount(6);
  const outlineBox = (await outline.boundingBox())!;
  const viewerBox = (await viewer.boundingBox())!;
  expect(outlineBox.x).toBeGreaterThanOrEqual(viewerBox.x + viewerBox.width);
  await page.mouse.move(5, 260);
  await page.screenshot({ path: testInfo.outputPath('viewer-desktop-expanded.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(toggle).toBeHidden();
  await expect(outline).toBeHidden();
  expect(await viewer.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await page.screenshot({ path: testInfo.outputPath('viewer-phone.png') });
});
