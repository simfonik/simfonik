import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAllSeries, getSeriesBySlug, getTapesBySeries } from "../../../lib/data";
import { TapeCard, FIRST_ROW } from "../../../components/TapeCard";

type Props = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  const series = getAllSeries();
  return series.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const series = getSeriesBySlug(slug);

  if (!series) {
    return {};
  }

  return {
    title: { absolute: `${series.name} – Series` },
    description: series.description ?? `All tapes in the ${series.name} series.`,
    robots: { index: false, follow: false },
  };
}

export default async function SeriesPage({ params }: Props) {
  const { slug } = await params;
  const series = getSeriesBySlug(slug);
  const tapes = getTapesBySeries(slug);

  if (!series || tapes.length === 0) {
    notFound();
  }

  return (
    <div className="min-h-screen">
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="font-mono text-[10px] uppercase tracking-[0.32em] text-[var(--muted)] mb-2">
          Series
        </p>
        <h1 className="page-title mb-4">
          {series.name}
        </h1>
        {series.description && (
          <p className="text-[var(--muted)] mb-10 max-w-3xl leading-relaxed">{series.description}</p>
        )}

        <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
          {tapes.map((tape, i) => (
            <TapeCard key={tape.id} tape={tape} alt={`${tape.title} mixtape`} eager={i < FIRST_ROW} />
          ))}
        </div>
      </main>
    </div>
  );
}
