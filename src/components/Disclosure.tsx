"use client";

import type { ReactNode } from "react";

// A native disclosure that closes after a link inside it is followed. It opens
// and closes without JavaScript too.
export function Disclosure({ summary, className, summaryClassName, children }: {
  summary: string; className?: string; summaryClassName?: string; children: ReactNode;
}) {
  return (
    <details className={className} onClick={event => {
      if ((event.target as Element).closest("a")) event.currentTarget.open = false;
    }}>
      <summary className={summaryClassName}>{summary}</summary>
      {children}
    </details>
  );
}
