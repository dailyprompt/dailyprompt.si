import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { format, getRadarDay, radarDays } from "@/lib/radar";
import { breadcrumbLd } from "@/lib/seo";
import { Radar } from "../Radar";

export function generateStaticParams() {
  return radarDays.map((d) => ({ date: d.date }));
}

const long = (date: string) => format(date, { month: "long", day: "numeric", year: "numeric" });

export async function generateMetadata({ params }: PageProps<"/radar/[date]">): Promise<Metadata> {
  const { date } = await params;
  if (!getRadarDay(date)) return {};
  return {
    title: `Release Radar, ${long(date)}`,
    description: `New AI releases as of ${long(date)}.`,
    alternates: { canonical: `/radar/${date}` },
  };
}

export default async function RadarDayPage({ params }: PageProps<"/radar/[date]">) {
  const { date } = await params;
  const day = getRadarDay(date);
  if (!day) notFound();
  return (
    <>
      <JsonLd data={breadcrumbLd([["Release Radar", "/radar"], [long(date), `/radar/${date}`]])} />
      <Radar day={day} />
    </>
  );
}
