import { BackLink } from "@/components/catalogue";
import { t } from "@/lib/strings";

export default function NotFound() {
  return (
    <main className="container-shell status-page">
      <h1>{t.errors.missing}</h1>
      <p>{t.errors.missingCopy}</p>
      <BackLink>{t.errors.home}</BackLink>
    </main>
  );
}
