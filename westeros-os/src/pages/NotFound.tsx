import { useEffect, useState } from "react";
import { Compass } from "lucide-react";
import { useSession } from "@/auth/session";
import { useT } from "@/i18n/i18n";
import { homeFor } from "@/modules/registry";
import { EmptyState, LinkButton } from "@/ui";
import { PageFallback } from "@/shell/AppShell";

/** true after `ms`: a "not found" / "not allowed" answer waits a moment, so it never flashes while a page or its data is still arriving (Mohammed 2026-12-12) */
export function useSettled(ms = 1500) {
  const [ok, setOk] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setOk(true), ms); return () => window.clearTimeout(t); }, [ms]);
  return ok;
}

export function NotFound() {
  const { t } = useT();
  const { role } = useSession();
  const settled = useSettled();
  if (!settled) return <PageFallback />;
  return <EmptyState className="mt-10" icon={<Compass />} title={t("notFound.title")} body={t("notFound.body")} action={<LinkButton to={homeFor(role)}>{t("soon.home")}</LinkButton>} />;
}
