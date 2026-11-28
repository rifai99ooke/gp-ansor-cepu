"use client";

import { Retry } from "@/components/retry";
import { t } from "@/lib/strings";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="container-shell status-page">
      <h1>{t.errors.unavailable}</h1>
      <p>{t.errors.message}</p>
      <Retry onClick={reset} />
    </main>
  );
}
