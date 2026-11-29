import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid';
import { getAllTapes, getTapesByDJSlug, getDJ, getDJLinks, getDJBio } from "../../../lib/data";
import { DJBio } from "./DJBio";
import { JsonLd } from "../../../components/JsonLd";
import { generateDJSchema } from "../../../lib/structured-data";
import { TapeCard, FIRST_ROW } from "../../../components/TapeCard";

// Shared DJ pill class — same hover-reveal outline as home grid
const DJ_LINK_CLASS = "dj-link";

// Helper to extract domain from URL
function extractDomain(url: string): string {
  try {
    const hostname = new URL(url).hostname;
    return hostname.replace('www.', '');
  } catch {
    return url;
  }
}

export async function generateStaticParams() {
  const tapes = getAllTapes();
  const slugs = new Set<string>();
  for (const tape of tapes) {
    for (const dj of tape.djs) {
      // Skip "unknown" - no page should be generated for it
      if (dj.slug !== 'unknown') {
        slugs.add(dj.slug);
      }
    }
  }
  return Array.from(slugs).map((slug) => ({ slug }));
}

type Props = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const dj = getDJ(slug);

  if (!dj) {
    return {};
  }

  return {
    title: {
      absolute: `${dj.name} mixtape archive`
    },
    description: `DJ mixes and recordings by ${dj.name}`,
  };
}

export default async function DJPage({ params }: Props) {
  const { slug } = await params;
  const dj = getDJ(slug);
  const tapes = getTapesByDJSlug(slug);
  const links = getDJLinks(slug);
  const bio = getDJBio(slug);

  if (tapes.length === 0 || !dj) {
    notFound();
  }

  return (
    <div className="min-h-screen">
      <JsonLd data={generateDJSchema(dj, bio, links)} />
      
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="page-title mb-4">
          {dj.name}
        </h1>

        {dj.aka && dj.aka.length > 0 && (
          <div className="mb-4 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--muted)]">
            <span>AKA</span>
            <div className="flex flex-wrap gap-2">
              {dj.aka.map((alias) => (
                <Link
                  key={alias.slug}
                  href={`/djs/${alias.slug}`}
                  className={DJ_LINK_CLASS}
                >
                  {alias.name}
                </Link>
              ))}
            </div>
          </div>
        )}

        {links.length > 0 && (
          <div className="mb-8 flex flex-wrap gap-4 font-mono text-[10px] uppercase tracking-[0.22em]">
            {links.map((link, i) => (
              <a
                key={i}
                href={link}
                target="_blank"
                rel="nofollow noopener noreferrer"
                className="text-[var(--text)] hover:text-[var(--accent-text)] inline-flex items-center gap-1 transition-colors"
              >
                {extractDomain(link)}
                <ArrowTopRightOnSquareIcon className="h-3 w-3" />
              </a>
            ))}
          </div>
        )}

        {bio && <DJBio bio={bio} />}

        <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
          {tapes.map((tape, i) => (
            <TapeCard key={tape.id} tape={tape} alt={`${tape.title} mixtape by ${dj.name}`} eager={i < FIRST_ROW} />
          ))}
        </div>
      </main>
    </div>
  );
}
