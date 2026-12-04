import { userClient } from "@/lib/server/supabase";

export const maxDuration = 60;

const UA = "Saring/1.0 (systematic review screening; open-access PDF lookup)";
const MAX_BYTES = 40 * 1024 * 1024;

async function getJson(url: string) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  return r.ok ? r.json() : null;
}

async function candidates(doi: string, pmid: string, email: string) {
  const urls: { url: string; source: string }[] = [];
  let landing: string | undefined;
  if (doi) {
    const u = await getJson(`https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=${encodeURIComponent(email)}`).catch(() => null);
    if (u) {
      landing = u.best_oa_location?.url ?? u.doi_url;
      const locs = [u.best_oa_location, ...(u.oa_locations ?? [])].filter(Boolean);
      for (const l of locs) if (l.url_for_pdf) urls.push({ url: l.url_for_pdf, source: `Unpaywall (${l.host_type ?? "oa"})` });
    }
  }
  const q = doi ? `DOI:"${doi}"` : `EXT_ID:${pmid} AND SRC:MED`;
  const e = await getJson(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(q)}&format=json&resultType=lite`).catch(() => null);
  const hit = e?.resultList?.result?.[0];
  if (hit?.pmcid) {
    urls.push({ url: `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${hit.pmcid}&blobtype=pdf`, source: "Europe PMC" });
    landing ??= `https://europepmc.org/article/PMC/${hit.pmcid}`;
  }
  return { urls, landing: landing ?? (doi ? `https://doi.org/${doi}` : `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`) };
}

async function download(url: string): Promise<Uint8Array | null> {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/pdf,*/*" }, redirect: "follow", signal: AbortSignal.timeout(25000) });
    if (!r.ok) return null;
    const len = Number(r.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > MAX_BYTES) return null;
    // must really be a PDF, not an HTML landing page
    const head = new TextDecoder().decode(buf.slice(0, 1024));
    return head.includes("%PDF") ? buf : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const caller = await userClient(req);
  if (!caller) return Response.json({ found: false, message: "Not signed in" }, { status: 401 });
  const { articleId } = (await req.json()) as { articleId: string };
  const { data: a, error } = await caller.client.from("articles").select("id,review_id,doi,pmid,title,pdf_path").eq("id", articleId).single();
  if (error || !a) return Response.json({ found: false, message: "Article not found" }, { status: 404 });
  if (a.pdf_path) return Response.json({ found: true });
  if (!a.doi && !a.pmid) return Response.json({ found: false, message: "This article has no DOI or PMID." });

  const email = process.env.UNPAYWALL_EMAIL || caller.user.email || "unpaywall@example.org";
  const { urls, landing } = await candidates(a.doi, a.pmid, email);
  for (const c of urls) {
    const pdf = await download(c.url);
    if (!pdf) continue;
    const path = `${a.review_id}/${a.id}/${Date.now()}_open_access.pdf`;
    const up = await caller.client.storage.from("pdfs").upload(path, pdf, { contentType: "application/pdf", upsert: true });
    if (up.error) return Response.json({ found: false, message: up.error.message }, { status: 500 });
    await caller.client.from("articles").update({ pdf_path: path, pdf_name: "Open-access PDF", pdf_source: c.source }).eq("id", a.id);
    return Response.json({ found: true, source: c.source });
  }
  return Response.json({ found: false, url: landing, message: urls.length ? "An open-access copy exists but could not be downloaded automatically." : "No open-access PDF found." });
}
