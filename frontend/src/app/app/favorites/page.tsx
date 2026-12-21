"use client";

import { Heart } from "lucide-react";
import { CardSkeleton, PropertyCardView } from "@/components/property";
import { Button, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { useLocale } from "@/lib/providers";
import type { PropertyCard } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function Favorites() {
  const { t } = useLocale();
  const { data, error, reload } = useApi<PropertyCard[]>("/api/me/favorites");
  return (
    <div>
      <PageHeader title={t("nav_saved")} subtitle={t("saved_sub")} />
      {error && <ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} />}
      {!data && !error && <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <CardSkeleton key={i} />)}</div>}
      {data && data.length === 0 && <EmptyState icon={<Heart className="size-5" />} title={t("no_saved")} action={<Button href="/search">{t("nav_search")}</Button>} />}
      {data && data.length > 0 && <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{data.map((p) => <PropertyCardView key={p.id} p={p} />)}</div>}
    </div>
  );
}
