import type { Metadata } from "next";
import { Library } from "@/components/library";
import { t } from "@/lib/strings";

export const metadata: Metadata = {
  title: t.library,
  robots: { index: false },
};
export default function LibraryPage() {
  return <Library />;
}
