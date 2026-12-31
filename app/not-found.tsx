import Link from "next/link";
export default function NotFound() {
  return <><div className="page-head"><h1>That page was not found</h1></div><p className="panel">The submission may belong to an earlier copy of the demo. <Link href="/">Go to the queue</Link></p></>;
}
