import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const TITLE = 'E2E Free Workflow';

test('a visitor browses, adds a free workflow to a chosen organization and finds it in the library', async ({
  page,
  request,
}) => {
  await page.goto('/');
  // The home page shows the product on one shelf (Featured, with a single
  // product). The top bar lists Prompts, Skills and Leaderboard, so a product
  // of any other type is reached from the shelf.
  const featured = page.getByRole('region', { name: 'Featured' });
  await expect(
    featured.getByRole('link', { name: new RegExp(TITLE) }),
  ).toBeVisible();
  const topBar = page.getByRole('navigation', { name: 'Main' });
  await expect(topBar.getByRole('link', { name: 'Leaderboard' })).toBeVisible();
  await expect(topBar.getByRole('link', { name: 'Workflows' })).toHaveCount(0);
  await featured.getByRole('link', { name: new RegExp(TITLE) }).click();

  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(page.getByText('Free', { exact: true })).toBeVisible();

  // The window always asks first, with the visitor's organizations to pick from.
  await page.getByRole('button', { name: 'Add to Genfeed' }).click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('radio', { name: /Visitor Studio/ }),
  ).toBeChecked();
  await dialog.getByRole('radio', { name: /Visitor Shop/ }).check();
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Added to Visitor Shop');
  // The workspace step carried the chosen organization, not the one Genfeed opened in.
  const install = await request.get('http://127.0.0.1:3299/last-install');
  expect(await install.json()).toEqual({ organizationId: 'visitor-org-2' });
  await page.getByRole('link', { name: 'Open your library' }).click();

  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(page.getByText('completed')).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download JSON' }).click(),
  ]);
  const payload = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(payload).toEqual({ workflow: { nodes: ['e2e-download-payload'] } });
});
