import CameraWorkflowPreview from '@components/camera-workflow-preview';
import PageHeader from '@components/page-header';
import ProductCatalog, { parsePageParam } from '@components/product-catalog';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { createIndexableMetadata } from '@/lib/seo';

export const metadata: Metadata = createIndexableMetadata('/workflows');

export const dynamic = 'force-dynamic';

export default async function WorkflowsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}): Promise<ReactNode> {
  const { page } = await searchParams;
  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <PageHeader
        title="Workflows"
        description="Ready-made workflows an agent runs to make a finished post, image or video"
      />
      {parsePageParam(page) === 1 && <CameraWorkflowPreview />}
      <ProductCatalog type="workflow" page={parsePageParam(page)} />
    </main>
  );
}
