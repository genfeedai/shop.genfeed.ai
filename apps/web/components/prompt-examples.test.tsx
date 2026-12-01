import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { type Listing, listingFromResource } from '@/lib/marketplace-api';
import PromptExamples from './prompt-examples';

function prompt(previewData: Record<string, unknown>): Listing {
  return listingFromResource({
    id: 'p1',
    attributes: {
      title: 'Thumbnail prompt',
      slug: 'genfeed/thumbnail-prompt',
      type: 'prompt',
      price: 0,
      previewData,
    },
  });
}

const VIDEO = {
  alt: 'A man looks at burnt toast.',
  aspectRatio: '9:16',
  mediaType: 'video',
  posterUrl: 'https://cdn.genfeed.ai/examples/toast.webp',
  url: 'https://cdn.genfeed.ai/examples/toast.mp4',
};
const PICTURE = {
  alt: 'A red thumbnail with a shocked face.',
  aspectRatio: '16:9',
  mediaType: 'image',
  url: 'https://cdn.genfeed.ai/examples/shock.webp',
};

describe('made with this prompt', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('shows every example as its own clip or picture under a heading', () => {
    vi.stubGlobal('React', React);

    const html = renderToStaticMarkup(
      <PromptExamples listing={prompt({ examples: [VIDEO, PICTURE] })} />,
    );

    expect(html).toContain('Made with this prompt');
    expect(html).toContain('src="https://cdn.genfeed.ai/examples/toast.mp4"');
    expect(html).toContain(
      'poster="https://cdn.genfeed.ai/examples/toast.webp"',
    );
    expect(html).toContain('aria-label="A man looks at burnt toast."');
    expect(html).toContain('alt="A red thumbnail with a shocked face."');
    expect(html).toContain('src="https://cdn.genfeed.ai/examples/shock.webp"');
  });

  test('renders nothing for a prompt with no examples', () => {
    vi.stubGlobal('React', React);

    expect(renderToStaticMarkup(<PromptExamples listing={prompt({})} />)).toBe(
      '',
    );
  });

  test('never renders an example from a host the store does not allow', () => {
    vi.stubGlobal('React', React);

    const html = renderToStaticMarkup(
      <PromptExamples
        listing={prompt({
          examples: [{ ...PICTURE, url: 'https://evil.example/shock.webp' }],
        })}
      />,
    );

    expect(html).toBe('');
  });

  test('shows at most four examples', () => {
    vi.stubGlobal('React', React);
    const many = Array.from({ length: 6 }, (_, index) => ({
      ...PICTURE,
      url: `https://cdn.genfeed.ai/examples/${index}.webp`,
    }));

    const html = renderToStaticMarkup(
      <PromptExamples listing={prompt({ examples: many })} />,
    );

    expect(html.match(/<img/g)).toHaveLength(4);
  });
});
