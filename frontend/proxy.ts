import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const host = request.headers.get("host")?.split(":")[0].toLowerCase();
  const { pathname, search } = request.nextUrl;
  const game = host === "play.axolot.to";
  const alias = ["juego", "app", "juega"].some(name => host === name + ".axolot.to");
  const apex = host === "axolot.to" || host === "www.axolot.to";
  const entry = pathname === "/play" || pathname === "/campaign" || pathname === "/";
  if ((game || alias || apex) && !(apex && pathname === "/")) {
    if (entry || ((alias || apex) && ["/play/campaign", "/play/campaign/recover"].includes(pathname))) {
      return NextResponse.redirect("https://play.axolot.to" + (entry ? "/play/campaign" : pathname) + search);
    }
  }
  return NextResponse.next();
}

export const config = { matcher: ["/", "/play", "/campaign", "/play/campaign", "/play/campaign/recover"] };
