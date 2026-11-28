"use client";

import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { t } from "@/lib/strings";

export function Retry({ onClick }: { onClick?: () => void }) {
  const router = useRouter();
  return (
    <button
      className="button"
      type="button"
      onClick={onClick || (() => router.refresh())}
    >
      <RotateCcw size={16} aria-hidden />
      {t.retry}
    </button>
  );
}
