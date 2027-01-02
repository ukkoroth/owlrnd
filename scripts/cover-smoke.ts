/**
 * Live check of the track drawings (docs/07-ai.md §8a; needs ANTHROPIC_API_KEY):
 *   npm run ai:covers -- <tracks.json> [out.json]
 * tracks.json: [{ "trackName": "…", "topics": ["…"] }]. Prints the time and cost; the drawings go to out.json
 * (default tmp/covers.json).
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { readFileSync, writeFileSync } from "node:fs";
import { and, eq, gte } from "drizzle-orm";

async function main() {
  const { drawCover } = await import("@/server/ai/drawCover");
  const { withAiContext } = await import("@/server/ai/usage");
  const { db } = await import("@/server/db");
  const { aiUsage } = await import("@/server/db/schema");
  const [file, outFile = "tmp/covers.json"] = process.argv.slice(2);
  if (!file) throw new Error("usage: npm run ai:covers -- <tracks.json> [out.json]");
  const tracks: { trackName: string; topics: string[] }[] = JSON.parse(readFileSync(file, "utf8"));
  const since = new Date(Date.now() - 1000);
  const out = await Promise.all(
    tracks.map(async (t) => {
      const t0 = Date.now();
      const cover = await withAiContext({ purpose: "draw_visuals", holder: null }, () => drawCover(t)).catch((e: Error) => (console.error(t.trackName, e.message), null));
      console.log(`${cover ? "DRAWN" : "none "}  ${((Date.now() - t0) / 1000).toFixed(0)} s  ${t.trackName}`);
      return { ...t, cover };
    }),
  );
  writeFileSync(outFile, JSON.stringify(out, null, 1));
  const rows = await db.select().from(aiUsage).where(and(eq(aiUsage.purpose, "draw_visuals"), gte(aiUsage.createdAt, since)));
  const total = rows.reduce((s, r) => s + Number(r.costUsd), 0);
  console.log(`\n${rows.length} calls, $${total.toFixed(3)} in all, $${(total / tracks.length).toFixed(3)} a track`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
