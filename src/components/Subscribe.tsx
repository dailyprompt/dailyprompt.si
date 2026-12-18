"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

export function Subscribe() {
  const [status, setStatus] = useState<"idle" | "pending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "pending") return;
    const data = new FormData(event.currentTarget);
    setStatus("pending");
    setError("");
    try {
      const result = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), company: data.get("company") }),
        signal: AbortSignal.timeout(15000),
      });
      const json = await result.json();
      if (result.ok && json.ok) { setStatus("done"); return; }
      setError(json.error || "We couldn’t send the confirmation. Please try again later.");
    } catch {
      setError("We couldn’t confirm the request. Check your inbox or try again in a few minutes.");
    }
    setStatus("error");
  }
  return (
    <section id="subscribe" aria-labelledby="subscribe-h" className="my-8 grid scroll-mt-8 gap-6 border-2 border-dashed border-ink p-5 md:grid-cols-2 md:items-center sm:p-8">
      <div>
        <p className="label mb-2">The free weekday email</p>
        <h2 id="subscribe-h" className="font-display text-3xl leading-tight font-bold">Start the morning with The Daily Prompt</h2>
        <p className="mt-3">Get the full issue in your inbox every weekday, including the week in review on Fridays.</p>
        <Link className="link mt-3 inline-block text-sm italic" href="/editions">Read a past issue</Link>
      </div>
      <div aria-live="polite">
        {status === "done" ? (
          <div>
            <h3 className="font-display text-xl font-bold">Check your inbox</h3>
            <p className="my-2">Use the confirmation link within 24 hours to join the list. If you don’t see it, check your spam folder.</p>
            <button type="button" className="link min-h-11 cursor-pointer" onClick={() => setStatus("idle")}>Use a different address</button>
          </div>
        ) : (
          <form method="post" action="/api/subscribe" onSubmit={subscribe}>
            <label htmlFor="signup-email" className="label">Email address</label>
            <div className="mt-2 flex flex-wrap gap-2">
              <input required id="signup-email" type="email" name="email" placeholder="you@example.com" autoComplete="email" maxLength={254} className="min-h-12 min-w-0 flex-[1_1_200px] border border-ink bg-paper px-3 text-base"/>
              <input type="text" name="company" tabIndex={-1} aria-hidden="true" autoComplete="off" className="absolute left-[-9999px] h-px w-px"/>
              <button type="submit" className="btn min-h-12 grow cursor-pointer disabled:opacity-60" disabled={status === "pending"}>{status === "pending" ? "Sending…" : "Subscribe free"}</button>
            </div>
            {error && <p role="alert" className="mt-3 font-bold">{error}</p>}
            <p className="mt-3 text-sm text-muted">We’ll send a confirmation first. Unsubscribe anytime. <Link className="link" href="/about#newsletter">Email privacy</Link></p>
            <noscript>Turn on JavaScript to subscribe.</noscript>
          </form>
        )}
      </div>
    </section>
  );
}
