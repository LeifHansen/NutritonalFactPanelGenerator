import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/signup"];

/**
 * Sends visitors without a session cookie to the login page. This is only a convenience check;
 * every API route validates the session against the database before touching data.
 */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = Boolean(req.cookies.get("bls_session")?.value);
  if (PUBLIC.includes(pathname)) return NextResponse.next();
  if (!hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/|_next/|favicon.ico|design/|.*\\.(?:svg|png|jpg|jpeg|webp|ico|txt|woff2?)$).*)"],
};
