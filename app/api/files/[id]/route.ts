import { getSession } from "@/lib/session";
import { fileBytes } from "@/lib/store";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, workspace } = await getSession();
  const file = await fileBytes(db, workspace, (await params).id);
  if (!file) return new Response("Not found", { status: 404 });
  const pdf = file.name.toLowerCase().endsWith(".pdf");
  return new Response(file.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      "content-type": pdf ? "application/pdf" : "application/octet-stream",
      "content-disposition": `${pdf ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=3600",
    },
  });
}
