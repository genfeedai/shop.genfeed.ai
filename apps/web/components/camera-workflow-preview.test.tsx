import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import CameraWorkflowPreview from './camera-workflow-preview';

test('shop links open the full loop or a bounded two-move test without a workspace or run parameter', () => {
  vi.stubGlobal('React', React);
  vi.stubEnv('NEXT_PUBLIC_GENFEED_APP_URL', 'https://app.example.com');
  try {
    const html = renderToStaticMarkup(<CameraWorkflowPreview />);
    expect(html).toContain('Use in Genfeed');
    const links = Array.from(
      html.matchAll(/href="([^"]+)"/g),
      (m) => new URL(m[1].replaceAll('&amp;', '&')),
    );
    expect(links.map((l) => l.searchParams.get('template'))).toEqual([
      'fashion-camera-loop',
      'camera-motion-test',
    ]);
    for (const url of links) {
      expect(url.origin + url.pathname).toBe(
        'https://app.example.com/onboarding/post-signup',
      );
      expect(Object.fromEntries(url.searchParams)).toEqual({
        template: url.searchParams.get('template'),
        utm_source: 'shop',
        utm_medium: 'referral',
        utm_campaign: 'fashion-camera-loop',
        utm_content: url.searchParams.get('template'),
      });
    }
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
