import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PageContent, splitFrontmatter } from './PageContent.js';
import type { PageDetail } from '../engine/types.js';

const page: PageDetail = {
  path: 'wiki/notes/observation.md',
  name: 'notes/observation',
  title: 'Observation',
  type: 'note',
  sensitivity: 'internal',
  section: 'notes',
  raw: `---
type: note
sensitivity: internal
---

Latency doubled [src: journal/2026-08-01]. See [[home]] and [[missing]].
A dangling receipt [src: journal/2099-01-01].
`,
  citations: [
    {
      raw: '[src: journal/2026-08-01]',
      line: 6,
      sourceRef: 'journal/2026-08-01',
      fragment: null,
      receipt: null,
      sourceId: 'source-1',
      sourceKind: 'journal',
      capturedAt: '2026-08-01T10:00:00.000Z',
    },
    {
      raw: '[src: journal/2099-01-01]',
      line: 7,
      sourceRef: 'journal/2099-01-01',
      fragment: null,
      receipt: null,
      sourceId: null,
      sourceKind: null,
      capturedAt: null,
    },
  ],
  outboundLinks: [
    { target: 'home', line: 6, path: 'wiki/meta/home.md' },
    { target: 'missing', line: 6, path: null },
  ],
  inboundLinks: [],
};

describe('splitFrontmatter', () => {
  it('separates YAML frontmatter from the body', () => {
    const { frontmatter, body } = splitFrontmatter('---\ntype: note\n---\n\nBody text\n');
    expect(frontmatter).toBe('type: note');
    expect(body).toBe('\nBody text\n');
  });

  it('leaves a page without frontmatter alone', () => {
    expect(splitFrontmatter('Just prose')).toEqual({ frontmatter: null, body: 'Just prose' });
  });
});

describe('PageContent', () => {
  it('renders citations as drill-down controls', async () => {
    const onOpenSource = vi.fn();
    render(<PageContent page={page} onOpenSource={onOpenSource} onOpenPage={vi.fn()} />);

    const citation = screen.getByRole('button', { name: 'journal/2026-08-01' });
    await userEvent.click(citation);
    expect(onOpenSource).toHaveBeenCalledWith('journal/2026-08-01');
  });

  it('marks unresolved citations as broken and refuses to drill into them', async () => {
    const onOpenSource = vi.fn();
    render(<PageContent page={page} onOpenSource={onOpenSource} onOpenPage={vi.fn()} />);

    const broken = screen.getByRole('button', { name: 'journal/2099-01-01' });
    expect((broken as HTMLButtonElement).disabled).toBe(true);
    expect(broken.className).toContain('citation--broken');
    await userEvent.click(broken);
    expect(onOpenSource).not.toHaveBeenCalled();
  });

  it('navigates resolved wiki links and marks broken ones', async () => {
    const onOpenPage = vi.fn();
    render(<PageContent page={page} onOpenSource={vi.fn()} onOpenPage={onOpenPage} />);

    await userEvent.click(screen.getByRole('button', { name: 'home' }));
    expect(onOpenPage).toHaveBeenCalledWith('wiki/meta/home.md');

    const broken = screen.getByRole('button', { name: 'missing' });
    expect((broken as HTMLButtonElement).disabled).toBe(true);
    expect(broken.className).toContain('wikilink--broken');
  });

  it('renders the prose around the tokens intact', () => {
    const { container } = render(
      <PageContent page={page} onOpenSource={vi.fn()} onOpenPage={vi.fn()} />,
    );
    expect(container.querySelector('.prose')?.textContent).toContain('Latency doubled');
    // Frontmatter renders as metadata, not as prose
    expect(container.querySelector('.prose__frontmatter')?.textContent).toContain('type: note');
    expect(container.querySelector('.prose')?.textContent).not.toContain('sensitivity: internal');
  });
});
