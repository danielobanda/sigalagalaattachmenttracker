import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const { username, password } = await request.json();
    if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
      return NextResponse.json({ error: "Enter your username and password." }, { status: 400 });
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !publishableKey || !serviceKey) {
      return NextResponse.json({ error: "Portal authentication is not configured. Contact the system administrator." }, { status: 503 });
    }

    const admin = createSupabaseClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: profile } = await admin.from("profiles").select("id,role,is_active").eq("username", username.trim()).maybeSingle();
    if (!profile || !profile.is_active) {
      return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
    }
    const { data: authUser, error: userError } = await admin.auth.admin.getUserById(profile.id);
    if (userError || !authUser.user?.email) {
      return NextResponse.json({ error: "This account is not fully configured. Contact the system administrator." }, { status: 403 });
    }

    const authClient = createSupabaseClient(url, publishableKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data, error } = await authClient.auth.signInWithPassword({ email: authUser.user.email, password });
    if (error || !data.session) {
      return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
    }

    let response = NextResponse.json({ ok: true, role: profile.role });
    const cookieClient = createServerClient(url, publishableKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet: { name: string; value: string; options?: any }[]) {
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { error: sessionError } = await cookieClient.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
    if (sessionError) return NextResponse.json({ error: "Unable to establish a secure session. Please try again." }, { status: 500 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return NextResponse.json({ error: "Unable to sign in right now. Please try again." }, { status: 500 });
  }
}
