"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <><div className="page-head"><h1>This page could not load</h1></div><p>Nothing was lost. <button className="plain" onClick={reset}>Try again</button></p></>;
}
