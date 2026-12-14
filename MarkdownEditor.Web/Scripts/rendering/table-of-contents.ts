type OutlineEntry = {
  level: number;
  item: HTMLLIElement;
  children?: HTMLUListElement;
};

/** Rebuilds the outline from the sanitized headings in one rendered document. */
export function renderTableOfContents(outline: HTMLElement, preview: HTMLElement): void {
  const list = document.createElement('ul');
  const ancestors: OutlineEntry[] = [];
  for (const heading of preview.querySelectorAll<HTMLHeadingElement>('h1, h2, h3, h4, h5, h6')) {
    if (preview.contains(heading.closest('[hidden]'))) continue;
    const label = headingLabel(heading);
    if (!label) continue;

    const level = Number(heading.tagName[1]);
    while (ancestors.length && ancestors[ancestors.length - 1].level >= level) ancestors.pop();
    const parent = ancestors[ancestors.length - 1];
    const item = createEntry(preview, heading, label);
    (parent ? childList(parent) : list).append(item);
    ancestors.push({ level, item });
  }
  outline.replaceChildren(list.childElementCount ? list : emptyOutline());
}

/** Uses readable heading text, including the alternative text of inline images. */
function headingLabel(heading: HTMLHeadingElement): string {
  const copy = heading.cloneNode(true) as HTMLHeadingElement;
  for (const hidden of copy.querySelectorAll('[hidden]')) hidden.remove();
  for (const image of copy.querySelectorAll('img')) image.replaceWith(image.alt);
  return copy.textContent.trim();
}

/** Adds a nested list only when a heading has a descendant heading. */
function childList(entry: OutlineEntry): HTMLUListElement {
  if (!entry.children) {
    entry.children = document.createElement('ul');
    entry.item.append(entry.children);
  }
  return entry.children;
}

/** Makes one outline item jump to its specific heading, including duplicate headings. */
function createEntry(preview: HTMLElement, heading: HTMLHeadingElement, label: string): HTMLLIElement {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', /** Jumps within the document without changing the URL. */ () => focusHeading(preview, heading));
  item.append(button);
  return item;
}

/** Reveals a heading inside document disclosures, then moves focus and scrolls to it. */
function focusHeading(preview: HTMLElement, heading: HTMLHeadingElement): void {
  let disclosure = heading.closest('details');
  while (disclosure && preview.contains(disclosure)) {
    disclosure.open = true;
    disclosure = disclosure.parentElement?.closest('details') ?? null;
  }
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'nearest' });
}

/** Gives an open outline a useful state for documents without headings. */
function emptyOutline(): HTMLParagraphElement {
  const message = document.createElement('p');
  message.textContent = 'No headings in this document.';
  return message;
}
