import type { User, InsertUser, Outfit, OutfitAnalysis } from "../drizzle/schema";
import type { completeOutfitRecord as mysqlComplete } from "./mysqlDb";
import { dbRest, supabaseRequest, storagePath } from "./supabase";

const eq = (value: string | number) => "eq." + value;
const now = () => new Date().toISOString();
const dates = <T>(row: T): T => {
  const copy = { ...row } as Record<string, unknown>;
  for (const key of ["createdAt", "updatedAt", "lastSignedIn"]) if (typeof copy[key] === "string") copy[key] = new Date(copy[key] as string);
  return copy as T;
};
export async function upsertUser(user: InsertUser): Promise<void> {
  const { openId, name, email, loginMethod, role, lastSignedIn } = user;
  await dbRest("fitcheck_users", { on_conflict: "openId" }, "POST", {
    openId, name, email, loginMethod, role, lastSignedIn: lastSignedIn ?? now(), updatedAt: now(),
  }, "resolution=merge-duplicates,return=minimal");
}
export async function getUserByOpenId(openId: string): Promise<User | undefined> {
  const rows = await dbRest<User[]>("fitcheck_users", { openId: eq(openId), limit: "1" });
  return rows[0] && dates(rows[0]);
}
type CreateOutfit = { userId: number; requestId: string; imageKey: string; imageUrl: string; imageFingerprint?: string; originalName?: string; category?: string };
export async function createOutfitRecord(input: CreateOutfit): Promise<Outfit> {
  const rows = await dbRest<Outfit[]>("fitcheck_outfits", { on_conflict: "userId,requestId" }, "POST", input, "resolution=merge-duplicates,return=representation");
  if (!rows[0]) throw new Error("Failed to create outfit record");
  return dates(rows[0]);
}
async function withAnalyses(outfits: Outfit[]): Promise<Array<{ outfit: Outfit; analysis: OutfitAnalysis | null }>> {
  if (!outfits.length) return [];
  const analyses = await dbRest<OutfitAnalysis[]>("fitcheck_analyses", { outfitId: `in.(${outfits.map(o => o.id).join(",")})` });
  return outfits.map(o => ({ outfit: dates(o), analysis: analyses.find(a => a.outfitId === o.id) ? dates(analyses.find(a => a.outfitId === o.id)!) : null }));
}
export async function findCompletedOutfitByFingerprint(userId: number, imageFingerprint: string, occasion?: string) {
  const rows = await dbRest<Outfit[]>("fitcheck_outfits", { userId: eq(userId), imageFingerprint: eq(imageFingerprint), analysisStatus: eq("completed"), ...(occasion ? { category: eq(occasion) } : {}), order: "createdAt.desc", limit: "1" });
  const result = (await withAnalyses(rows))[0];
  return result?.analysis ? { outfit: result.outfit, analysis: result.analysis } : undefined;
}
export async function completeOutfitRecord(outfitId: number, result: Parameters<typeof mysqlComplete>[1]) {
  const score = (x: number | null | undefined) => x == null ? null : Math.round(x * 10);
  await dbRest("fitcheck_analyses", { on_conflict: "outfitId" }, "POST", {
    outfitId, outfitScore: score(result.scores.outfit.score), colorScore: score(result.scores.color.score),
    fitScore: score(result.scores.fit.score), shoesScore: score(result.scores.shoes.score),
    stylingScore: score(result.scores.styling.score), occasionSuitabilityScore: score(result.scores.occasion_suitability?.score),
    overallScore: Math.round(result.overall_score * 10), confidence: Math.round(result.confidence * 100),
    verdict: result.verdict, summary: result.summary, strengths: result.strengths, improvements: result.improvements, coverage: result.coverage,
  }, "resolution=merge-duplicates,return=minimal");
  await dbRest("fitcheck_outfits", { id: eq(outfitId) }, "PATCH", { analysisStatus: "completed", errorCode: null, updatedAt: now() }, "return=minimal");
}
export async function failOutfitRecord(outfitId: number, errorCode: string) {
  await dbRest("fitcheck_outfits", { id: eq(outfitId) }, "PATCH", { analysisStatus: "failed", errorCode, updatedAt: now() }, "return=minimal");
}
export async function listUserOutfits(userId: number, limit = 24, offset = 0) {
  return withAnalyses(await dbRest<Outfit[]>("fitcheck_outfits", { userId: eq(userId), order: "createdAt.desc", limit: String(limit), offset: String(offset) }));
}
export async function getUserOutfit(userId: number, outfitId: number) {
  return (await withAnalyses(await dbRest<Outfit[]>("fitcheck_outfits", { userId: eq(userId), id: eq(outfitId), limit: "1" })))[0];
}
export async function deleteUserOutfit(userId: number, outfitId: number) {
  const owned = await getUserOutfit(userId, outfitId);
  if (!owned) return { deleted: false } as const;
  const key = owned.outfit.imageKey;
  if (!key.startsWith(`outfits/${userId}/`)) throw new Error("Invalid storage ownership");
  const removed = await supabaseRequest(storagePath(key), { method: "DELETE" });
  if (!removed.ok && removed.status !== 404) throw new Error("Could not delete private image");
  await dbRest("fitcheck_outfits", { userId: eq(userId), id: eq(outfitId) }, "DELETE", undefined, "return=minimal");
  return { deleted: true } as const;
}
export async function createFeedback(input: { userId?: number; category: string; message: string }) {
  await dbRest("fitcheck_feedback", {}, "POST", input, "return=minimal");
  return { submitted: true } as const;
}
