import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { editions, getEdition } from "@/lib/data";
import { abs, breadcrumbLd, SITE_NAME } from "@/lib/seo";
import { Issue } from "../Issue";

export function generateStaticParams() {
  return editions.map((e) => ({ date: e.date }));
}

export async function generateMetadata({ params }: PageProps<"/editions/[date]">): Promise<Metadata> {
  const { date } = await params;
  const e = getEdition(date);
  if (!e) return {};
  const path = "/editions/" + e.date;
  return {
    title: e.headline + " · No. " + e.edition,
    description: e.dek,
    alternates: { canonical: path },
    openGraph: {
      type: "article",
      title: e.headline,
      description: e.dek,
      publishedTime: e.date,
      siteName: SITE_NAME,
      url: path,
      images: ["/og.jpg"],
    },
  };
}

export default async function EditionPage({ params }: PageProps<"/editions/[date]">) {
  const { date } = await params;
  const e = getEdition(date);
  if (!e) notFound();
  const path = "/editions/" + e.date;
  return (
    <>
      <JsonLd data={[
        breadcrumbLd([["The archive", "/editions"], ["No. " + e.edition, path]]),
        {
          "@context": "https://schema.org",
          "@type": "NewsArticle",
          mainEntityOfPage: abs(path),
          headline: e.headline,
          description: e.dek,
          datePublished: e.date,
          publisher: { "@type": "Organization", name: SITE_NAME },
        },
      ]} />
      <Issue edition={e} />
    </>
  );
}
