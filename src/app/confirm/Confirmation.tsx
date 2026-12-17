"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export function Confirmation() {
  const token = useRef("");
  const [status, setStatus] = useState<"ready" | "sending" | "done" | "retry" | "invalid" | "optout">("ready");
  const [message, setMessage] = useState("");

  useEffect(() => {
    // Strip the fragment from history without making an opt-in request.
    if (window.location.hash) {
      token.current = window.location.hash.slice(1);
      window.history.replaceState(window.history.state, "", "/confirm");
    }
  }, []);

  async function confirm() {
    if (status === "sending") return;
    if (!token.current) {
      setMessage("Please open the link in your confirmation email or request a new one.");
      setStatus("invalid");
      return;
    }
    setStatus("sending");
    setMessage("");
    try {
      const response = await fetch("/api/subscribe/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.current }),
      });
      const result = await response.json();
      if (response.ok && result.ok) {
        token.current = "";
        setStatus("done");
      } else {
        setMessage(result.error || "Please try again in a few minutes.");
        setStatus(response.status === 400 ? "invalid" : response.status === 409 ? "optout" : "retry");
      }
    } catch {
      setMessage("We couldn’t reach the subscription service. Please try again.");
      setStatus("retry");
    }
  }

  return (
    <div aria-live="polite">
      <h1 className="mb-4 mt-2 font-display text-4xl font-bold">
        {status === "done" ? "You’re on the list." : status === "optout" ? "You’re still opted out." : "Confirm your subscription"}
      </h1>
      {status === "done" ? (
        <p>The Daily Prompt will arrive on weekday mornings, with a review of the week each Friday.</p>
      ) : message ? (
        <p>{message}</p>
      ) : (
        <p>Get our free AI briefing every weekday morning, including the Friday review. Unsubscribe anytime.</p>
      )}
      {status === "invalid" ? (
        <Link className="btn mt-6" href="/#subscribe">Request a new link</Link>
      ) : status === "done" || status === "optout" ? (
        <Link className="btn mt-6" href="/editions">Browse the archive</Link>
      ) : (
        <button type="button" className="btn mt-6 disabled:opacity-60" disabled={status === "sending"} onClick={confirm}>
          {status === "sending" ? "Confirming…" : "Confirm my subscription"}
        </button>
      )}
      <noscript><p>To confirm, enable JavaScript and reopen the link in your email.</p></noscript>
    </div>
  );
}
