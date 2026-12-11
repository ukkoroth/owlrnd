import "server-only";
import { rules } from "@/config/rules";
import { licenceAllowed } from "@/domain/facts";

/**
 * Wikimedia Commons, for the real pictures on facts from history (owner, 2026-12-11). Search only bitmap files whose
 * licence lets us show them with a credit (public domain, CC0, CC BY, CC BY-SA), and copy the chosen one to our own
 * storage, so pages never load from Wikimedia. Requests are slow and identified, as Wikimedia's API rules ask.
 */
const API = "https://commons.wikimedia.org/w/api.php";
const AGENT = "owlrnd/0.3 (https://owlrnd.com; learning app, fetches a few pictures per track)";

export type CommonsFile = { title: string; cardUrl: string; pageUrl: string; licence: string; author: string; width: number; height: number; mime: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plain = (html: string | undefined) =>
  (html ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { headers: { "User-Agent": AGENT, "Api-User-Agent": AGENT }, signal: AbortSignal.timeout(20_000) });
  await sleep(rules.facts.commonsDelayMs);
  return res;
}

/** Up to `limit` files for `query` with an allowed licence, best match first. */
export async function searchCommons(query: string, limit = rules.facts.pictureCandidates): Promise<CommonsFile[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: String(limit * 3),
    gsrsearch: `${query} filetype:bitmap`,
    prop: "imageinfo",
    iiprop: "url|extmetadata|size|mime",
    iiurlwidth: "640",
  });
  const res = await get(`${API}?${params}`);
  if (!res.ok) throw new Error(`Commons search failed: ${res.status}`);
  const data = (await res.json()) as {
    query?: { pages?: Record<string, { index?: number; title: string; imageinfo?: { thumburl?: string; descriptionurl: string; width: number; height: number; thumbwidth?: number; thumbheight?: number; mime: string; extmetadata?: Record<string, { value?: string }> }[] }> };
  };
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const out: CommonsFile[] = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii?.thumburl || !/^image\/(jpeg|png|gif|webp)$/.test(ii.mime)) continue;
    const licence = plain(ii.extmetadata?.LicenseShortName?.value);
    if (!licenceAllowed(licence)) continue;
    out.push({
      title: p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, ""),
      cardUrl: ii.thumburl,
      pageUrl: ii.descriptionurl,
      licence,
      author: plain(ii.extmetadata?.Artist?.value).slice(0, 120) || "Unknown",
      width: ii.thumbwidth ?? ii.width,
      height: ii.thumbheight ?? ii.height,
      mime: ii.mime,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** The bytes of a Commons picture (a thumbnail URL from searchCommons), at most 3 MB. */
export async function downloadCommons(url: string): Promise<{ data: Buffer; contentType: string }> {
  if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url)) throw new Error("Not a Commons file");
  const res = await get(url);
  if (!res.ok) throw new Error(`Commons download failed: ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length > 3_000_000) throw new Error("Commons file too large");
  return { data, contentType: res.headers.get("content-type")?.split(";")[0] ?? "image/jpeg" };
}
