import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { Nav } from "@/components/nav";
import { PersonSwitch } from "@/components/person-switch";
import { Tour, TourButton } from "@/components/tour";
import { Waves } from "@/components/waves";
import { people } from "@/lib/people";
import { getSession } from "@/lib/session";
import "./globals.css";

const font = Figtree({ subsets: ["latin"], display: "swap" });
export const metadata: Metadata = { title: { default: "Submissions | Tarnfield", template: "%s | Tarnfield" }, description: "Submission intake and underwriting triage. A demonstration with made-up data." };
export const dynamic = "force-dynamic";
export const maxDuration = 180;

export default async function Layout({ children }: { children: ReactNode }) {
  const { person } = await getSession();
  return (
    <html lang="en" className={font.className}>
      <body>
        <a className="skip" href="#content">Skip to content</a>
        <Waves />
        <header className="top">
          <Link href="/" className="brand">Tarnfield</Link>
          <Nav />
          <PersonSwitch current={person.id} people={people.map(({ id, name, title }) => ({ id, name, title }))} />
        </header>
        <main id="content">{children}</main>
        <Tour />
        <footer>Demonstration for a fictional insurer. All businesses, people and documents are made up. <Link href="/policy-system">Policy system stand-in</Link> <Link href="/pilot">Proposed pilot</Link> <TourButton kind="link">Take the tour</TourButton></footer>
        <Analytics />
      </body>
    </html>
  );
}
