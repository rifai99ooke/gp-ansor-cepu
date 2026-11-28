import { t } from "@/lib/strings";

export default function ReaderLoading() {
  return (
    <main
      className="reader-shell reader-loading"
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">{t.loading}</span>
      <div className="skeleton" />
    </main>
  );
}
