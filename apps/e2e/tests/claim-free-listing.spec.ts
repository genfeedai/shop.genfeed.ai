import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const TITLE = 'E2E Free Prompt';

test('a visitor browses, adds a free prompt to a chosen organization and finds it in the library', async ({
  page,
  request,
}) => {
  await page.goto('/');
  // The home page shows the product on the Featured shelf, and the top bar lists its type next to the Leaderboard.
  const featured = page.getByRole('region', { name: 'Featured' });
  await expect(
    featured.getByRole('link', { name: new RegExp(TITLE) }),
  ).toBeVisible();
  const topBar = page.getByRole('navigation', { name: 'Main' });
  await expect(topBar.getByRole('link', { name: 'Leaderboard' })).toBeVisible();
  await expect(topBar.getByRole('link', { name: 'Prompts' })).toBeVisible();
  await featured.getByRole('link', { name: new RegExp(TITLE) }).click();
  await page.waitForURL((url) => url.pathname !== '/');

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
  expect(await install.json()).toEqual({
    organizationId: 'visitor-org-2',
    body: {},
  });
  await page.getByRole('link', { name: 'Open your library' }).click();

  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(page.getByText('completed')).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download JSON' }).click(),
  ]);
  const payload = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(payload).toEqual({ template: 'e2e-download-payload' });
});

test('a workflow asks which brand it starts with, and is added with that brand', async ({
  page,
  request,
}) => {
  await page.goto('/workflows');
  await page
    .getByRole('link', { name: /E2E Free Workflow/ })
    .first()
    .click();
  await page.waitForURL((url) => url.pathname !== '/workflows');
  await page.getByRole('button', { name: 'Add to Genfeed' }).click();
  const dialog = page.getByRole('dialog');
  const add = dialog.getByRole('button', { name: 'Add', exact: true });

  // One brand is picked already; several wait for the visitor.
  await dialog.getByRole('radio', { name: /Visitor Studio/ }).check();
  await expect(
    dialog.getByRole('radio', { name: 'Visitor Brand', exact: true }),
  ).toBeChecked();
  await expect(add).toBeEnabled();
  await dialog.getByRole('radio', { name: /Visitor Shop/ }).check();
  await expect(add).toBeDisabled();
  await dialog
    .getByRole('radio', { name: 'Outlet Brand', exact: true })
    .check();
  await add.click();

  await expect(page.getByRole('status')).toContainText('Added to Visitor Shop');
  const install = await request.get('http://127.0.0.1:3299/last-install');
  expect(await install.json()).toEqual({
    organizationId: 'visitor-org-2',
    body: { brandId: 'visitor-org-2-brand-2' },
  });
});
