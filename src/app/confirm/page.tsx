import type { Metadata } from "next";
import { Confirmation } from "./Confirmation";

export const metadata: Metadata = {
  title: "Confirm your subscription",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ConfirmPage() {
  return (
    <section className="mx-auto max-w-2xl px-4 py-12 text-center sm:px-6">
      <p className="label">The morning briefing</p>
      <Confirmation />
    </section>
  );
}
