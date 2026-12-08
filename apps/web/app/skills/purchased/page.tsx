import PageHeader from '@components/page-header';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Skills Pro Purchased — Genfeed Shop',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function SkillsPurchasedPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string | string[] }>;
}): Promise<ReactNode> {
  const { session_id } = await searchParams;
  const sessionId = Array.isArray(session_id) ? session_id[0] : session_id;

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <PageHeader
        title="Skills Pro Bundle Purchased"
        description="Your Skills Pro receipt is on its way to your email."
      />
      <section className="mt-8 space-y-4 rounded-xl border border-white/10 bg-white/5 p-6">
        <p className="text-sm text-white/80">
          Install your Skills Pro packs with the receipt ID from your
          confirmation email:
        </p>
        <pre className="overflow-x-auto rounded-lg bg-black/50 p-4 text-sm text-white">
          <code>bunx @genfeedai/skills-pro install &lt;receipt-id&gt;</code>
        </pre>
        {sessionId ? (
          <p className="text-xs text-white/50">
            Checkout session: <code>{sessionId}</code>
          </p>
        ) : null}
        <div className="pt-2">
          <Link
            href="/skills"
            className="text-sm font-medium text-white underline"
          >
            Back to Skills
          </Link>
        </div>
      </section>
    </main>
  );
}
