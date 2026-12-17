// Existing MySQL deployments remain supported; external deployments may use Supabase.
import * as mysql from "./mysqlDb";
import * as supabase from "./supabaseDb";
import { supabaseConfigured } from "./supabase";
const provider = supabaseConfigured() ? supabase : mysql;
export const getDb = mysql.getDb;
export const upsertUser = provider.upsertUser;
export const getUserByOpenId = provider.getUserByOpenId;
export const createOutfitRecord = provider.createOutfitRecord;
export const findCompletedOutfitByFingerprint = provider.findCompletedOutfitByFingerprint;
export const completeOutfitRecord = provider.completeOutfitRecord;
export const failOutfitRecord = provider.failOutfitRecord;
export const listUserOutfits = provider.listUserOutfits;
export const getUserOutfit = provider.getUserOutfit;
export const deleteUserOutfit = provider.deleteUserOutfit;
export const createFeedback = provider.createFeedback;
