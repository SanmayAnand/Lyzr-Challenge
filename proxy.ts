import { NextResponse, type NextRequest } from "next/server";

/** Gives each visitor their own copy of the demo, so people testing at the same time do not affect each other. */
export function proxy(request: NextRequest) {
  if (request.cookies.has("workspace")) return NextResponse.next();
  const id = crypto.randomUUID();
  request.cookies.set("workspace", id);
  const response = NextResponse.next({ request: { headers: new Headers(request.headers) } });
  response.cookies.set("workspace", id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 60, path: "/" });
  return response;
}
export const config = { matcher: ["/((?!_next|.*\\.(?:mjs|wasm|ico|svg|png)$).*)"] };
