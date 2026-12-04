import { adminClient, userClient } from "@/lib/server/supabase";

export async function POST(req: Request) {
  const caller = await userClient(req);
  if (!caller) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { reviewId, emails } = (await req.json()) as { reviewId: string; emails: string[]; message?: string };
  const { data: allowed } = await caller.client.rpc("can_edit", { rid: reviewId });
  if (!allowed) return Response.json({ error: "Not allowed" }, { status: 403 });

  const admin = adminClient();
  if (!admin) {
    return Response.json({
      sent: [],
      skipped: emails,
      note: "Invitations saved. Email sending needs SUPABASE_SERVICE_ROLE_KEY on the server; invitees join when they sign up with that email.",
    });
  }
  const origin = req.headers.get("origin") ?? new URL(req.url).origin;
  const sent: string[] = [];
  const skipped: string[] = [];
  for (const raw of emails) {
    const email = raw.trim().toLowerCase();
    const { data: prof } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
    if (prof) {
      // existing account: add them straight away
      const { data: inv } = await admin.from("review_invites").select("role").eq("review_id", reviewId).eq("email", email).maybeSingle();
      await admin.from("review_members").upsert({ review_id: reviewId, user_id: prof.id, role: inv?.role ?? "collaborator" }, { onConflict: "review_id,user_id", ignoreDuplicates: true });
      await admin.from("review_invites").update({ accepted_at: new Date().toISOString() }).eq("review_id", reviewId).eq("email", email);
      skipped.push(email);
      continue;
    }
    const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${origin}/reviews` });
    if (error) skipped.push(email);
    else sent.push(email);
  }
  return Response.json({ sent, skipped });
}
