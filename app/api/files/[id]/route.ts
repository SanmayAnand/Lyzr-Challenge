import { getSession } from "@/lib/session";
import { fileBytes } from "@/lib/store";

// Only these open in the browser. Everything else is downloaded.
const shown: Record<string, string | undefined> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, workspace } = await getSession();
  const file = await fileBytes(db, workspace, (await params).id);
  if (!file) return new Response("Not found", { status: 404 });
  const type = shown[file.name.toLowerCase().split(".").pop()!];
  return new Response(file.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      "content-type": type ?? "application/octet-stream",
      "content-disposition": `${type ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=3600",
    },
  });
}
