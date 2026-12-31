"use client";
import { useState } from "react";

/** The client gave 1,200 submissions and 45 minutes. The new time is for the reader to choose, because nobody has measured it. */
export function TimeSaved({ perMonth, minutesNow, assistants }: { perMonth: number; minutesNow: number; assistants: number }) {
  const [minutes, setMinutes] = useState(20);
  const hours = Math.round((perMonth * (minutesNow - minutes)) / 60);
  return (
    <section className="panel what-if">
      <h2>What a shorter check would free up</h2>
      <label htmlFor="minutes">If checking one submission took <strong>{minutes} minutes</strong> instead of {minutesNow}</label>
      <input id="minutes" type="range" min={5} max={minutesNow} step={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-valuetext={`${minutes} minutes`} />
      <p className="figure" aria-live="polite">{hours.toLocaleString("en-US")} hours</p>
      <p>a month across {perMonth.toLocaleString("en-US")} submissions, or about {Math.round(hours / assistants)} hours for each of the {assistants} assistants.</p>
      <p className="hint">The {minutes} minutes is your assumption, not a result. A pilot has to measure it.</p>
    </section>
  );
}
