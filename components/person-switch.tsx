"use client";
import { useTransition } from "react";
import { switchPerson } from "@/lib/actions";

export function PersonSwitch({ current, people }: { current: string; people: { id: string; name: string; title: string }[] }) {
  const [pending, start] = useTransition();
  return (
    <label className="person">
      <span>Working as</span>
      <select value={current} disabled={pending} onChange={(e) => start(() => switchPerson(e.target.value))}>
        {people.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.title}</option>)}
      </select>
    </label>
  );
}
