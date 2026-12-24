import { createClient } from "@supabase/supabase-js";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

const MAX_SUBMANAGERS = 50;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return Response.json({ error: "Sign in required." }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    console.error("Submanager accounts need NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SECRET_KEY.");
    return Response.json({ error: "Account creation is not set up on the server." }, { status: 500 });
  }

  const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) return Response.json({ error: "Invalid session." }, { status: 401 });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: manager } = await admin.from("profiles").select("role").eq("id", user.id).single();
  if (manager?.role !== "manager") return Response.json({ error: "Manager access required." }, { status: 403 });

  let accounts: unknown;
  try { accounts = (await request.json())?.accounts; } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  if (!Array.isArray(accounts) || !accounts.length || accounts.length > MAX_SUBMANAGERS) {
    return Response.json({ error: `Upload between 1 and ${MAX_SUBMANAGERS} accounts at a time.` }, { status: 400 });
  }

  const { count, error: countError } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("manager_id", user.id);
  if (countError || count === null) return Response.json({ error: "Could not check your current accounts. Try again." }, { status: 500 });
  if (count + accounts.length > MAX_SUBMANAGERS) {
    return Response.json({ error: `You have ${count} submanagers. The limit is ${MAX_SUBMANAGERS}.` }, { status: 400 });
  }

  const created: { id: string; name: string; email: string }[] = [];
  const errors: string[] = [];
  for (const [index, account] of (accounts as (Record<string, unknown> | null)[]).entries()) {
    const row = `Row ${index + 2}`;
    const name = String(account?.name ?? "").trim();
    const email = String(account?.email ?? "").trim().toLowerCase();
    const password = String(account?.password ?? "");
    if (!name || name.length > 100) { errors.push(`${row}: enter a name of up to 100 characters.`); continue; }
    if (email.length > 254 || !EMAIL.test(email)) { errors.push(`${row}: enter a valid email.`); continue; }
    if (password.length < MIN_PASSWORD_LENGTH || password.length > 72) { errors.push(`${row}: use a password of ${MIN_PASSWORD_LENGTH} to 72 characters.`); continue; }
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
    if (error || !data.user) {
      console.error("Submanager account creation failed:", error?.code);
      errors.push(`${row}: ${error?.code === "email_exists" ? "this email already has an account." : error?.code === "weak_password" ? "choose a stronger password." : "the account could not be created."}`);
      continue;
    }
    const { error: profileError } = await admin.from("profiles").upsert({ id: data.user.id, email, name, role: "submanager", manager_id: user.id });
    if (profileError) {
      console.error("Submanager profile failed:", profileError.code);
      await admin.auth.admin.deleteUser(data.user.id);
      errors.push(`${row}: the account could not be created.`);
      continue;
    }
    created.push({ id: data.user.id, name, email });
  }
  return Response.json({ created: created.length, people: created, errors });
}
