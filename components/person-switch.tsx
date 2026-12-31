"use client";
import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { switchPerson } from "@/lib/actions";

export function PersonSwitch({ current, people }: { current: string; people: { id: string; name: string; title: string }[] }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const person = people.find((p) => p.id === current)!;

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function onKey(e: KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); }
      return;
    }
    if (e.key === "Escape") return close();
    if (e.key === "Tab") return setOpen(false);
    const items = [...box.current!.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: (at + 1) % items.length, ArrowUp: (at - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    items[to].focus();
  }

  return (
    <div className="person" ref={box} onKeyDown={onKey}>
      <button ref={trigger} type="button" className="person-now" data-person={current} disabled={pending} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span><small>Working as</small> <strong>{person.name}</strong></span>
        <svg width="12" height="8" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="m1 1.500 5 5 5-5" /></svg>
      </button>
      {open && (
        <div className="person-menu" role="menu" aria-label="Working as">
          {people.map((p) => (
            <button key={p.id} type="button" role="menuitemradio" aria-checked={p.id === current} tabIndex={-1} data-choose={p.id} onClick={() => { close(); if (p.id !== current) start(() => switchPerson(p.id)); }}>
              <strong>{p.name}</strong><small>{p.title}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
