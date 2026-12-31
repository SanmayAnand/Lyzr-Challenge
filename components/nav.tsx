"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [["/", "Queue"], ["/new", "New"], ["/performance", "Performance"], ["/audit", "Audit"], ["/agents", "Agents"]] as const;

export function Nav() {
  const path = usePathname();
  const active = path.endsWith("/record") ? "/audit" : path.startsWith("/s/") ? "/" : path.startsWith("/agents") ? "/agents" : path === "/pilot" ? "/performance" : path;
  return <nav aria-label="Main">{links.map(([href, label]) => <Link key={href} href={href} aria-current={active === href ? "page" : undefined}>{label}</Link>)}</nav>;
}
