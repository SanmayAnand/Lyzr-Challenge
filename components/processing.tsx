"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Shown while a submission is in line. Keeps asking the server until the files have been read. */
export function Processing({ refName }: { refName: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("Reading the files. This usually takes under a minute.");
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const again = (ms: number) => { if (!stopped) timer = setTimeout(ask, ms); };
    async function ask() {
      try {
        const reply = await fetch(`/api/process/${refName}`, { method: "POST" });
        const { state, retryAt } = await reply.json();
        if (stopped) return;
        if (state === "done" || state === "failed") return router.refresh();
        if (state === "not-allowed") return setMessage("Google's free AI service cannot be offered in your country, so new files cannot be read here. The ready-made samples all work.");
        const wait = retryAt ? Math.max(2_000, +new Date(retryAt) - Date.now()) : 4_000;
        if (wait > 120_000) setMessage(`The AI has reached today's limit. This submission is saved and will be read when the limit resets at ${new Date(retryAt).toLocaleString()}. Everything else still works.`);
        else if (retryAt) setMessage("The AI service is busy. Your submission is in line and will be read shortly.");
        again(Math.min(wait, 60_000));
      } catch {
        if (!stopped) setMessage("The connection dropped. Trying again.");
        again(5_000);
      }
    }
    ask();
    return () => { stopped = true; clearTimeout(timer); };
  }, [refName, router]);
  return <section className="panel reading" role="status" style={{ display: "flex" }}><span className="pulse" aria-hidden /><p>{message}</p></section>;
}
