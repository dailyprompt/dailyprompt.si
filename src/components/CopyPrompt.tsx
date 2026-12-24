"use client";

import { useState } from "react";

export function CopyPrompt({ text, className }: { text: string; className?: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied");
    } catch {
      setStatus("Select the text to copy it");
    }
    setTimeout(() => setStatus(""), 2500);
  }
  return <button type="button" className={"btn cursor-pointer " + className} onClick={copy} aria-live="polite">{status || "Copy prompt"}</button>;
}
