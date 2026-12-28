import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { radarDays } from "@/lib/radar";
import { breadcrumbLd } from "@/lib/seo";
import { Radar } from "./Radar";

export const metadata: Metadata = {
  title: "Release Radar",
  description: "New releases from Claude, ChatGPT, Gemini, Grok and other AI tools, updated every weekday.",
  alternates: { canonical: "/radar" },
};

export default function RadarPage() {
  if (!radarDays.length) notFound();
  return (
    <>
      <JsonLd data={breadcrumbLd([["Release Radar", "/radar"]])} />
      <Radar day={radarDays[0]} />
    </>
  );
}
