import { NextResponse } from "next/server";
import { createClient, setRememberSession } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const requestedNext = url.searchParams.get("next");
  const next = requestedNext?.startsWith("/") && !requestedNext.startsWith("//")
    ? requestedNext
    : "/dashboard";

  if (code) {
    const supabase = await createClient(null);
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      await setRememberSession(null);
      return NextResponse.redirect(new URL(next, url.origin));
    }
  }

  return NextResponse.redirect(
    new URL(
      "/login?message=" + encodeURIComponent("Não foi possível confirmar a sessão. Tenta iniciar sessão novamente."),
      url.origin,
    ),
  );
}
