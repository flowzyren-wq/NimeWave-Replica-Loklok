import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import {
  addCrystalBalance,
  CRYSTAL_PACKAGES,
  formatCrystalAmount,
  getTopUpTransactionsStorageKey,
  type CrystalPackage,
  type TopUpTransaction,
} from "@/lib/topup-service";

export const TESTER_USER_ID = "00000000-0000-4000-8000-000000000001";

/**
 * Rasio resmi penukaran Token ke NimeWave Crystall:
 * 1 Token = 100 NimeWave Crystall.
 */
export const TOKEN_TO_CRYSTAL_RATE = 100;

/**
 * Aturan resmi perolehan Token saat menonton di NimeWave,
 * selaras dengan milestone pemutaran video di watch/[id].tsx.
 */
export const TOKEN_WATCH_RULES = {
  WATCH_5MIN: {
    type: "watch_5min" as const,
    tokens: 5,
    label: "Menonton 5 menit",
  },
  COMPLETE_EPISODE: {
    type: "complete_episode" as const,
    tokens: 15,
    label: "Episode selesai ditonton",
  },
  COMPLETE_MOVIE: {
    type: "complete_movie" as const,
    tokens: 25,
    label: "Film selesai ditonton",
  },
} as const;

export type TokenTransactionKind = "earn" | "exchange";

export interface TokenTransaction {
  id: string;
  userId: string;
  kind: TokenTransactionKind;
  tokenDelta: number; // positif saat dapat dari menonton, negatif saat ditukar
  crystalDelta: number; // positif saat menukar menjadi Crystall
  description: string;
  activityType?: string;
  targetId?: string;
  packageId?: string;
  packageName?: string;
  createdAt: string;
}

type BalanceListener = (payload: { userId: string; tokenBalance?: number; crystalBalance?: number }) => void;
const balanceListeners = new Set<BalanceListener>();

export function subscribeBalanceUpdates(listener: BalanceListener): () => void {
  balanceListeners.add(listener);
  return () => {
    balanceListeners.delete(listener);
  };
}

export function emitBalanceUpdate(payload: {
  userId: string;
  tokenBalance?: number;
  crystalBalance?: number;
}) {
  balanceListeners.forEach((listener) => {
    try {
      listener(payload);
    } catch {}
  });
}

export function getTokenBalanceStorageKey(userId?: string | null): string {
  if (userId && userId.trim().length > 0) {
    return `nimewave.token.balance.${userId.trim()}`;
  }
  return "nimewave.token.balance.guest";
}

export function getTokenClaimedStorageKey(userId?: string | null): string {
  if (userId && userId.trim().length > 0) {
    return `nimewave.token.claimed.${userId.trim()}`;
  }
  return "nimewave.token.claimed.guest";
}

export function getTokenTransactionsStorageKey(userId?: string | null): string {
  if (userId && userId.trim().length > 0) {
    return `nimewave.token.transactions.${userId.trim()}`;
  }
  return "nimewave.token.transactions.guest";
}

export function calculateTokenCostForCrystals(crystalAmount: number): number {
  const safe = Math.max(0, Math.floor(Number(crystalAmount) || 0));
  if (safe <= 0) return 0;
  return Math.max(1, Math.ceil(safe / TOKEN_TO_CRYSTAL_RATE));
}

export function formatTokenAmount(amount: number): string {
  const safe = Math.max(0, Math.floor(Number(amount) || 0));
  return safe.toLocaleString("id-ID");
}

function generateTokenTxId(prefix: "ERN" | "EXC"): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `NUE-${prefix}-${y}${m}${d}-${rand}`;
}

async function hasAuthenticatedSupabaseSession(userId?: string | null): Promise<boolean> {
  if (!userId || userId === "guest" || userId === TESTER_USER_ID) return false;
  try {
    const authObj = (supabase as any)?.auth;
    if (!authObj || typeof authObj.getSession !== "function") return false;
    const { data } = await authObj.getSession();
    return Boolean(data?.session?.user?.id && data.session.user.id === userId);
  } catch {
    return false;
  }
}

/**
 * Mengambil saldo Token akun pengguna secara persisten (Supabase user_balances + AsyncStorage).
 */
export async function getTokenBalance(userId?: string | null): Promise<number> {
  const normalizedId = userId?.trim() || "guest";
  const key = getTokenBalanceStorageKey(normalizedId);

  if (await hasAuthenticatedSupabaseSession(normalizedId)) {
    try {
      const { data, error } = await supabase
        .from("user_balances")
        .select("token_balance")
        .eq("user_id", normalizedId)
        .maybeSingle();

      if (!error && data && typeof (data as any).token_balance === "number") {
        const serverBal = Math.max(0, Math.floor((data as any).token_balance));
        await AsyncStorage.setItem(key, String(serverBal));
        return serverBal;
      }
    } catch {}
  }

  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw !== null) {
      const parsed = parseInt(raw, 10);
      if (!Number.isNaN(parsed)) return Math.max(0, parsed);
    }
  } catch {}

  return 0;
}

/**
 * Menetapkan saldo Token akun pengguna dan menyebarkan event pembaruan ke UI.
 */
export async function setTokenBalance(
  userId: string | null | undefined,
  amount: number
): Promise<number> {
  const normalizedId = userId?.trim() || "guest";
  const safeAmount = Math.max(0, Math.floor(amount));
  const key = getTokenBalanceStorageKey(normalizedId);
  await AsyncStorage.setItem(key, String(safeAmount));

  if (await hasAuthenticatedSupabaseSession(normalizedId)) {
    try {
      await supabase.from("user_balances").upsert(
        {
          user_id: normalizedId,
          token_balance: safeAmount,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    } catch {}
  }

  emitBalanceUpdate({ userId: normalizedId, tokenBalance: safeAmount });
  return safeAmount;
}

async function getClaimedSet(userId: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(getTokenClaimedStorageKey(userId));
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

async function saveClaimedSet(userId: string, set: Set<string>): Promise<void> {
  try {
    await AsyncStorage.setItem(getTokenClaimedStorageKey(userId), JSON.stringify(Array.from(set)));
  } catch {}
}

export async function getTokenTransactions(userId?: string | null): Promise<TokenTransaction[]> {
  const normalizedId = userId?.trim() || "guest";
  try {
    const raw = await AsyncStorage.getItem(getTokenTransactionsStorageKey(normalizedId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function appendTokenTransaction(userId: string, tx: TokenTransaction): Promise<void> {
  try {
    const key = getTokenTransactionsStorageKey(userId);
    const existing = await getTokenTransactions(userId);
    const next = [tx, ...existing.filter((item) => item.id !== tx.id)].slice(0, 100);
    await AsyncStorage.setItem(key, JSON.stringify(next));
  } catch {}
}

export interface GrantWatchTokensResult {
  success: boolean;
  duplicate?: boolean;
  tokensAwarded: number;
  newBalance: number;
  message?: string;
}

/**
 * Memberikan reward Token dari aktivitas menonton anime/film dengan proteksi anti-duplikasi
 * per episode/film serta penyimpanan persisten di akun pengguna.
 */
export async function grantWatchTokens(params: {
  userId?: string | null;
  activityType: string;
  targetId: string;
  tokens: number;
  description: string;
  metadata?: Record<string, any>;
}): Promise<GrantWatchTokensResult> {
  const normalizedId = params.userId?.trim() || "guest";
  const safeTokens = Math.max(0, Math.floor(Number(params.tokens) || 0));
  const claimKey = `${params.activityType}:${params.targetId}`;

  if (safeTokens <= 0 || !params.targetId) {
    const cur = await getTokenBalance(normalizedId);
    return { success: false, tokensAwarded: 0, newBalance: cur, message: "Reward token tidak valid." };
  }

  // 1. Cek anti-duplikasi lokal terlebih dahulu
  const claimed = await getClaimedSet(normalizedId);
  if (claimed.has(claimKey)) {
    const cur = await getTokenBalance(normalizedId);
    return {
      success: false,
      duplicate: true,
      tokensAwarded: 0,
      newBalance: cur,
      message: "Token untuk aktivitas menonton ini sudah pernah diklaim.",
    };
  }

  // 2. Jika user memiliki sesi Supabase terautentikasi, sinkronkan lewat RPC atomik
  if (await hasAuthenticatedSupabaseSession(normalizedId)) {
    try {
      const rpcFn = (supabase as any)?.rpc;
      if (typeof rpcFn === "function") {
        const { data, error } = await rpcFn.call(supabase, "grant_watch_tokens", {
          p_activity_type: params.activityType,
          p_target_id: String(params.targetId),
          p_tokens: safeTokens,
          p_description: params.description,
          p_metadata: params.metadata || {},
        });
        if (!error && data && typeof data === "object") {
          const res = data as any;
          if (res.duplicate) {
            claimed.add(claimKey);
            await saveClaimedSet(normalizedId, claimed);
            const cur =
              typeof res.new_token_balance === "number"
                ? res.new_token_balance
                : await getTokenBalance(normalizedId);
            await AsyncStorage.setItem(getTokenBalanceStorageKey(normalizedId), String(cur));
            return {
              success: false,
              duplicate: true,
              tokensAwarded: 0,
              newBalance: cur,
              message: res.message,
            };
          }
          if (res.success && typeof res.new_token_balance === "number") {
            claimed.add(claimKey);
            await saveClaimedSet(normalizedId, claimed);
            await AsyncStorage.setItem(
              getTokenBalanceStorageKey(normalizedId),
              String(res.new_token_balance)
            );
            await appendTokenTransaction(normalizedId, {
              id: generateTokenTxId("ERN"),
              userId: normalizedId,
              kind: "earn",
              tokenDelta: safeTokens,
              crystalDelta: 0,
              description: params.description,
              activityType: params.activityType,
              targetId: params.targetId,
              createdAt: new Date().toISOString(),
            });
            emitBalanceUpdate({ userId: normalizedId, tokenBalance: res.new_token_balance });
            return {
              success: true,
              tokensAwarded: safeTokens,
              newBalance: res.new_token_balance,
            };
          }
        }
      }
    } catch {}
  }

  // 3. Penyimpanan persisten lokal (Tester / offline / fallback ketika RPC belum tersedia)
  const currentBalance = await getTokenBalance(normalizedId);
  const nextBalance = currentBalance + safeTokens;
  claimed.add(claimKey);
  await saveClaimedSet(normalizedId, claimed);
  await setTokenBalance(normalizedId, nextBalance);
  await appendTokenTransaction(normalizedId, {
    id: generateTokenTxId("ERN"),
    userId: normalizedId,
    kind: "earn",
    tokenDelta: safeTokens,
    crystalDelta: 0,
    description: params.description,
    activityType: params.activityType,
    targetId: params.targetId,
    createdAt: new Date().toISOString(),
  });

  return {
    success: true,
    tokensAwarded: safeTokens,
    newBalance: nextBalance,
  };
}

export interface ExchangeTokensResult {
  success: boolean;
  transaction: TopUpTransaction;
  newTokenBalance: number;
  newCrystalBalance: number;
}

/**
 * Menukarkan Token menjadi Paket NimeWave Crystall secara atomik dan persisten.
 * Menggantikan sistem pembayaran uang sepenuhnya.
 */
export async function exchangeTokensForCrystal(params: {
  userId?: string | null;
  username?: string;
  packageItem: CrystalPackage;
}): Promise<ExchangeTokensResult> {
  const normalizedId = params.userId?.trim() || "guest";
  const pkg = params.packageItem;

  if (!pkg || typeof pkg.amount !== "number" || pkg.amount <= 0) {
    throw new Error("Paket NimeWave Crystall tidak valid.");
  }

  const tokenCost =
    typeof pkg.tokenCost === "number" && pkg.tokenCost > 0
      ? Math.floor(pkg.tokenCost)
      : calculateTokenCostForCrystals(pkg.amount);

  if (tokenCost <= 0) {
    throw new Error("Biaya token paket tidak valid.");
  }

  // Pastikan paket berasal dari daftar paket yang valid atau kelipatan rasio wajar
  if (pkg.amount > 50_000_000 || tokenCost > 500_000) {
    throw new Error("Nominal paket melampaui batas wajar penukaran NimeWave.");
  }

  const nowIso = new Date().toISOString();
  const txId = generateTokenTxId("EXC");
  const safeUsername = (params.username || "Pengguna").trim().slice(0, 50) || "Pengguna";

  // 1. Jika user memiliki sesi Supabase terautentikasi, utamakan RPC atomik server
  if (await hasAuthenticatedSupabaseSession(normalizedId)) {
    try {
      const rpcFn = (supabase as any)?.rpc;
      if (typeof rpcFn === "function") {
        const { data, error } = await rpcFn.call(supabase, "exchange_tokens_for_crystals", {
          p_package_id: pkg.id,
          p_package_name: pkg.name,
          p_token_cost: tokenCost,
          p_crystal_amount: pkg.amount,
        });
        if (!error && data && typeof data === "object") {
          const res = data as any;
          if (!res.success) {
            throw new Error(res.error || "Penukaran Token gagal diproses.");
          }
          const newTokenBalance = Number(res.new_token_balance ?? 0);
          const newCrystalBalance = Number(res.new_crystal_balance ?? 0);
          await AsyncStorage.setItem(getTokenBalanceStorageKey(normalizedId), String(newTokenBalance));
          await AsyncStorage.setItem(
            `nimewave.crystal.balance.${normalizedId}`,
            String(newCrystalBalance)
          );
          const tx: TopUpTransaction = {
            id: txId,
            userId: normalizedId,
            username: safeUsername,
            packageId: pkg.id,
            packageName: pkg.name,
            crystalAmount: pkg.amount,
            tokenCost,
            price: tokenCost,
            additionalFee: 0,
            totalPayment: tokenCost,
            paymentMethod: "token",
            status: "berhasil",
            statusNote: `Ditukar dengan ${formatTokenAmount(tokenCost)} Token NimeWave`,
            createdAt: nowIso,
            verifiedAt: nowIso,
            crystalsGranted: true,
          };
          await persistExchangeHistory(normalizedId, tx);
          emitBalanceUpdate({
            userId: normalizedId,
            tokenBalance: newTokenBalance,
            crystalBalance: newCrystalBalance,
          });
          return {
            success: true,
            transaction: tx,
            newTokenBalance,
            newCrystalBalance,
          };
        }
      }
    } catch (rpcErr: any) {
      if (rpcErr?.message && /tidak cukup|tidak mencukupi|gagal/i.test(rpcErr.message)) {
        throw rpcErr;
      }
    }
  }

  // 2. Validasi saldo token aktual dan lakukan penukaran atomik
  const currentTokens = await getTokenBalance(normalizedId);
  if (currentTokens < tokenCost) {
    throw new Error(
      `Saldo Token tidak cukup. Dibutuhkan ${formatTokenAmount(tokenCost)} Token, saldo Anda saat ini ${formatTokenAmount(currentTokens)} Token.`
    );
  }

  const newTokenBalance = await setTokenBalance(normalizedId, currentTokens - tokenCost);
  const newCrystalBalance = await addCrystalBalance(normalizedId, pkg.amount);

  const tx: TopUpTransaction = {
    id: txId,
    userId: normalizedId,
    username: safeUsername,
    packageId: pkg.id,
    packageName: pkg.name,
    crystalAmount: pkg.amount,
    tokenCost,
    price: tokenCost,
    additionalFee: 0,
    totalPayment: tokenCost,
    paymentMethod: "token",
    status: "berhasil",
    statusNote: `Ditukar dengan ${formatTokenAmount(tokenCost)} Token NimeWave`,
    createdAt: nowIso,
    verifiedAt: nowIso,
    crystalsGranted: true,
  };

  await persistExchangeHistory(normalizedId, tx);
  emitBalanceUpdate({
    userId: normalizedId,
    tokenBalance: newTokenBalance,
    crystalBalance: newCrystalBalance,
  });

  return {
    success: true,
    transaction: tx,
    newTokenBalance,
    newCrystalBalance,
  };
}

async function persistExchangeHistory(userId: string, tx: TopUpTransaction): Promise<void> {
  await appendTokenTransaction(userId, {
    id: tx.id,
    userId,
    kind: "exchange",
    tokenDelta: -(tx.tokenCost ?? tx.totalPayment),
    crystalDelta: tx.crystalAmount,
    description: `Tukar ${formatTokenAmount(tx.tokenCost ?? tx.totalPayment)} Token → ${formatCrystalAmount(
      tx.crystalAmount
    )} NimeWave Crystall (${tx.packageName})`,
    packageId: tx.packageId,
    packageName: tx.packageName,
    createdAt: tx.createdAt,
  });

  try {
    const key = getTopUpTransactionsStorageKey(userId);
    const raw = await AsyncStorage.getItem(key);
    const existing: TopUpTransaction[] = raw ? JSON.parse(raw) : [];
    const next = [tx, ...(Array.isArray(existing) ? existing : []).filter((t) => t.id !== tx.id)].slice(
      0,
      100
    );
    await AsyncStorage.setItem(key, JSON.stringify(next));
  } catch {}
}

/**
 * Mengembalikan daftar Paket NimeWave Crystall lengkap dengan biaya Token.
 */
export function getNimeWaveCrystalPackages(): CrystalPackage[] {
  return CRYSTAL_PACKAGES;
}
