import fs from "node:fs";
import path from "node:path";
import { frontier as FRONTIER } from "../../scripts/radar.mjs";

// Release Radar: one file per weekday in data/radar, named for the day it
// runs. A weekday covers releases since the last one, so Monday covers Friday
// and the weekend, and Friday's page shows the whole week.
export type Release = {
  company: string;
  tool?: string;
  released: string;
  title: string;
  url: string;
  // Listed first for its company on the weekly page.
  top?: boolean;
  // Main releases say what they do and who gets them. Smaller ones are links.
  what?: string;
  who?: string;
};
export type RadarDay = {
  date: string;
  releases: Release[];
  popular?: Release;
  ahead?: { company: string; date: string; text: string; url: string }[];
};

export const isFrontier = (r: Release) => FRONTIER.includes(r.company);

const dir = path.join(process.cwd(), "data/radar");
const isDay = (d: RadarDay) =>
  Array.isArray(d.releases) &&
  d.releases.every((r) => r.company && r.title && /^\d{4}-\d{2}-\d{2}$/.test(r.released) && /^https:\/\//.test(r.url));

// A damaged file is left out so it can never stop the paper from publishing.
export const radarDays: RadarDay[] = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
  .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
  .sort()
  .reverse()
  .flatMap((f) => {
    try {
      const day = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as RadarDay;
      return isDay(day) ? [{ ...day, date: f.slice(0, 10) }] : [];
    } catch {
      return [];
    }
  });

export const getRadarDay = (date: string) => radarDays.find((d) => d.date === date);

const utc = (iso: string) => new Date(iso + "T12:00:00Z");
export const weekday = (iso: string) => utc(iso).getUTCDay();
export const addDays = (iso: string, n: number) =>
  new Date(utc(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  utc(iso).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

export const isWeekly = (day: RadarDay) => weekday(day.date) === 5;
export const weeklies = radarDays.filter(isWeekly);

// This week's pages up to and including `day`, oldest first.
export function weekOf(day: RadarDay) {
  const monday = addDays(day.date, 1 - weekday(day.date));
  return radarDays.filter((d) => d.date >= monday && d.date <= day.date).reverse();
}

// Frontier companies first, then the rest in the order they appear, with each
// company's releases together.
export function byCompany(releases: Release[]) {
  const names = [...new Set([...FRONTIER, ...releases.map((r) => r.company)])];
  return names
    .map((company) => ({ company, releases: releases.filter((r) => r.company === company) }))
    .filter((g) => g.releases.length);
}
