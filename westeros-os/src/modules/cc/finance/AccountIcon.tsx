/** رمز لكل حساب حسب طبيعته (Saqr 2026-12-25): البنك بنك، الخزينة خزنة، المحفظة محفظة... والتجميعي ملف. */
import { Bike, Boxes, Building2, ChartPie, Coins, CreditCard, Factory, HandCoins, Landmark, Package, Percent, Receipt, ShoppingCart, Smartphone, TrendingUp, Truck, UserRound, Users, Vault, Wallet, type LucideIcon } from "lucide-react";
import type { FinAccount } from "@/data/financeTypes";
import { cn } from "@/lib/cn";

type A = Pick<FinAccount, "kind" | "type" | "system" | "postable" | "name">;

const BY_KIND: Partial<Record<FinAccount["kind"], [LucideIcon, string]>> = {
  cash: [Vault, "خزينة"], bank: [Landmark, "بنك"], wallet: [Wallet, "محفظة إلكترونية"], inventory: [Package, "مخزون"], supplier: [Factory, "مورد"],
  customer: [Users, "عميل"], employee: [UserRound, "موظف"], tax: [Percent, "ضريبة"], fixed_asset: [Building2, "أصل ثابت"],
};
const BY_TYPE: Record<FinAccount["type"], [LucideIcon, string]> = {
  asset: [Coins, "أصل"], liability: [HandCoins, "التزام"], equity: [ChartPie, "حقوق ملكية"], revenue: [TrendingUp, "إيراد"], cogs: [ShoppingCart, "تكلفة مبيعات"], expense: [Receipt, "مصروف"],
};
/** the colour of each family, so a glance tells the kind */
const TONE: Record<FinAccount["type"], string> = {
  asset: "text-sky-600 bg-sky-500/10", liability: "text-rose-600 bg-rose-500/10", equity: "text-violet-600 bg-violet-500/10",
  revenue: "text-emerald-600 bg-emerald-500/10", cogs: "text-amber-600 bg-amber-500/10", expense: "text-orange-600 bg-orange-500/10",
};

export function iconOf(a: A, linked?: boolean): [LucideIcon, string] {
  const sys = a.system ?? "";
  const n = a.name.ar;
  if (sys.startsWith("aggregator") || /طلبات|توصيل/.test(n) && (a.kind === "customer" || linked)) return sys === "aggregators.fleets" || /توصيل/.test(n) ? [Truck, "شركة توصيل"] : [Bike, "برنامج طلبات"];
  if (sys === "wallet.card" || /فيزا|ماكينة/.test(n)) return [CreditCard, "فيزا"];
  if (sys === "wallet.instapay" || sys === "wallet.vodafone" || /انستاباي|فودافون|كاش/.test(n) && a.kind === "wallet") return [Smartphone, "محفظة موبايل"];
  if (sys.startsWith("stock.") || a.kind === "inventory") return /بضاعة بالطريق/.test(n) ? [Truck, "بضاعة بالطريق"] : [a.postable ? Package : Boxes, "مخزون"];
  return BY_KIND[a.kind] ?? BY_TYPE[a.type];
}

export function AccountIcon({ a, linked, className }: { a: A; linked?: boolean; className?: string }) {
  const [Icon, label] = iconOf(a, linked);
  return (
    <span title={label} aria-label={label} className={cn("grid size-6 shrink-0 place-items-center rounded-md", TONE[a.type], className)}>
      <Icon className="size-3.5" />
    </span>
  );
}
