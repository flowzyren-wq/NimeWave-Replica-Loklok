import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import * as Clipboard from "expo-clipboard";
import { AppIcon } from "@/components/app-icon";
import { NimeWaveTokenIcon } from "@/components/token-icon";
import { hapticLight, hapticSuccess, hapticWarning } from "@/lib/haptics";
import { useAnirakuAuth } from "@/providers/auth-provider";
import {
  CRYSTAL_PACKAGES,
  type CrystalPackage,
  type TopUpTransaction,
  getCrystalBalance,
  fetchCrystalPackages,
} from "@/lib/topup-service";
import {
  TOKEN_TO_CRYSTAL_RATE,
  TOKEN_WATCH_RULES,
  exchangeTokensForCrystal,
  formatTokenAmount,
  getTokenBalance,
  getTokenTransactions,
  subscribeBalanceUpdates,
  type TokenTransaction,
} from "@/lib/token-service";

const TOPUP_BG = require("@/assets/images/topup/topup-bg.jpg");
const TOPUP_CRYSTAL = require("@/assets/images/topup/topup-crystal.png");

export { CRYSTAL_PACKAGES, type CrystalPackage };

export default function TokenExchangeScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const { user, profile } = useAnirakuAuth();

  const userId = user?.id || null;
  const username =
    profile?.username ||
    profile?.display_name ||
    user?.email?.split("@")[0] ||
    "Pengguna";

  // 1: Pilih Paket NimeWave Crystall
  // 2: Konfirmasi Penukaran Token
  // 3: Penukaran Berhasil
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [selectedPkg, setSelectedPkg] = useState<CrystalPackage | null>(null);
  const [completedTx, setCompletedTx] = useState<TopUpTransaction | null>(null);

  const [tokenBalance, setTokenBalanceState] = useState<number>(0);
  const [crystalBalance, setCrystalBalanceState] = useState<number>(0);
  const [tokenHistory, setTokenHistory] = useState<TokenTransaction[]>([]);
  const [availablePackages, setAvailablePackages] = useState<CrystalPackage[]>(CRYSTAL_PACKAGES);

  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(true);
  const [isExchanging, setIsExchanging] = useState<boolean>(false);
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<boolean>(false);

  const cardWidth = Math.floor((Math.min(windowWidth, 600) - 32 - 12) / 2);

  const reloadData = useCallback(async () => {
    setIsLoadingInitial(true);
    try {
      const [tokens, crystals, history, pkgs] = await Promise.all([
        getTokenBalance(userId),
        getCrystalBalance(userId),
        getTokenTransactions(userId),
        fetchCrystalPackages(),
      ]);
      setTokenBalanceState(tokens);
      setCrystalBalanceState(crystals);
      setTokenHistory(history);
      setAvailablePackages(pkgs.length > 0 ? pkgs : CRYSTAL_PACKAGES);
    } catch {
      // Tetap gunakan fallback lokal bila terjadi error jaringan
    } finally {
      setIsLoadingInitial(false);
    }
  }, [userId]);

  useEffect(() => {
    void reloadData();
  }, [reloadData]);

  useFocusEffect(
    useCallback(() => {
      void reloadData();
    }, [reloadData])
  );

  useEffect(() => {
    const targetId = userId?.trim() || "guest";
    return subscribeBalanceUpdates((payload) => {
      if (payload.userId !== targetId) return;
      if (typeof payload.tokenBalance === "number") {
        setTokenBalanceState(payload.tokenBalance);
      }
      if (typeof payload.crystalBalance === "number") {
        setCrystalBalanceState(payload.crystalBalance);
      }
    });
  }, [userId]);

  const handleSelectPackage = (pkg: CrystalPackage) => {
    hapticLight();
    setSelectedPkg(pkg);
    setActiveStep(2);
  };

  const handleExchangeNow = async () => {
    if (!selectedPkg || isExchanging) return;

    if (tokenBalance < selectedPkg.tokenCost) {
      hapticWarning();
      const shortage = selectedPkg.tokenCost - tokenBalance;
      Alert.alert(
        "Token Belum Mencukupi",
        `Penukaran Paket NimeWave Crystall (${selectedPkg.name}) membutuhkan ${formatTokenAmount(
          selectedPkg.tokenCost
        )} Token. Anda masih membutuhkan ${formatTokenAmount(
          shortage
        )} Token lagi.\n\nTonton anime di NimeWave untuk mengumpulkan Token!`
      );
      return;
    }

    hapticLight();
    setIsExchanging(true);
    try {
      const result = await exchangeTokensForCrystal({
        userId,
        username,
        packageItem: selectedPkg,
      });

      setTokenBalanceState(result.newTokenBalance);
      setCrystalBalanceState(result.newCrystalBalance);
      setCompletedTx(result.transaction);

      const updatedHistory = await getTokenTransactions(userId);
      setTokenHistory(updatedHistory);

      hapticSuccess();
      setActiveStep(3);
    } catch (err: any) {
      hapticWarning();
      Alert.alert(
        "Penukaran Gagal",
        err?.message || "Tidak dapat menukarkan Token saat ini. Silakan coba lagi."
      );
    } finally {
      setIsExchanging(false);
    }
  };

  const handleCopyTxId = async (txId: string) => {
    hapticSuccess();
    try {
      await Clipboard.setStringAsync(txId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {}
  };

  const handleReset = () => {
    hapticLight();
    setCompletedTx(null);
    setSelectedPkg(null);
    setActiveStep(1);
  };

  const selectedTokenCost = selectedPkg?.tokenCost ?? 0;
  const hasEnoughTokens = selectedPkg ? tokenBalance >= selectedTokenCost : false;
  const remainingTokensAfter = selectedPkg ? Math.max(0, tokenBalance - selectedTokenCost) : tokenBalance;

  return (
    <View style={styles.root}>
      <Image
        source={TOPUP_BG}
        style={StyleSheet.absoluteFillObject}
        contentFit="cover"
        transition={200}
      />

      <LinearGradient
        colors={[
          "rgba(9, 9, 11, 0.76)",
          "rgba(9, 9, 11, 0.88)",
          "rgba(9, 9, 11, 0.97)",
        ]}
        style={StyleSheet.absoluteFillObject}
      />

      <SafeAreaView edges={["top", "left", "right"]} style={styles.safeContainer}>
        {/* ─── HEADER BAR: BACK + JUDUL + SALDO TOKEN & CRYSTALL ─── */}
        <View style={styles.headerBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Kembali"
            onPress={() => {
              hapticLight();
              if (activeStep === 2) {
                setActiveStep(1);
              } else if (activeStep === 3) {
                handleReset();
              } else {
                router.back();
              }
            }}
            style={({ pressed }) => [styles.backBtn, pressed && styles.btnPressed]}
            hitSlop={10}
          >
            <AppIcon name="arrow-left" size={22} color="#F4F4F6" />
          </Pressable>

          <View style={styles.titleWrap}>
            <Text style={styles.titleText} numberOfLines={1}>
              Tukar Token
            </Text>
          </View>

          <View style={styles.headerBalancesRow}>
            <View style={styles.tokenPill} accessibilityLabel={`Saldo Token ${tokenBalance}`}>
              <NimeWaveTokenIcon size={16} />
              {isLoadingInitial ? (
                <ActivityIndicator size="small" color="#6C5CE7" style={{ transform: [{ scale: 0.72 }] }} />
              ) : (
                <Text style={styles.tokenPillText}>{formatTokenAmount(tokenBalance)}</Text>
              )}
            </View>

            <View style={styles.balancePill} accessibilityLabel={`Saldo Crystall ${crystalBalance}`}>
              <Image source={TOPUP_CRYSTAL} style={styles.balancePillIcon} contentFit="contain" />
              {isLoadingInitial ? (
                <ActivityIndicator size="small" color="#6C5CE7" style={{ transform: [{ scale: 0.72 }] }} />
              ) : (
                <Text style={styles.balancePillText}>{crystalBalance.toLocaleString("id-ID")}</Text>
              )}
            </View>
          </View>
        </View>

        {/* ─── INDIKATOR TAHAPAN PENUKARAN ─── */}
        <View style={styles.stepIndicatorRow}>
          <Pressable
            onPress={() => {
              hapticLight();
              setActiveStep(1);
            }}
            style={styles.stepItem}
          >
            <View
              style={[
                styles.stepCircle,
                activeStep === 1
                  ? styles.stepCircleActive
                  : activeStep > 1
                  ? styles.stepCircleDone
                  : styles.stepCircleInactive,
              ]}
            >
              {activeStep > 1 ? (
                <AppIcon name="check" size={12} color="#0B0C10" />
              ) : (
                <Text
                  style={[
                    styles.stepNumber,
                    activeStep === 1 ? styles.stepNumberActive : styles.stepNumberInactive,
                  ]}
                >
                  1
                </Text>
              )}
            </View>
            <Text
              style={[
                styles.stepLabel,
                activeStep === 1 ? styles.stepLabelActive : styles.stepLabelInactive,
              ]}
            >
              Pilih Paket
            </Text>
          </Pressable>

          <View
            style={[styles.stepLine, activeStep >= 2 ? styles.stepLineActive : styles.stepLineInactive]}
          />

          <Pressable
            disabled={!selectedPkg}
            onPress={() => {
              if (selectedPkg) {
                hapticLight();
                setActiveStep(2);
              }
            }}
            style={[styles.stepItem, !selectedPkg && styles.stepItemDisabled]}
          >
            <View
              style={[
                styles.stepCircle,
                activeStep === 2
                  ? styles.stepCircleActive
                  : activeStep > 2
                  ? styles.stepCircleDone
                  : styles.stepCircleInactive,
              ]}
            >
              {activeStep > 2 ? (
                <AppIcon name="check" size={12} color="#0B0C10" />
              ) : (
                <Text
                  style={[
                    styles.stepNumber,
                    activeStep === 2 ? styles.stepNumberActive : styles.stepNumberInactive,
                  ]}
                >
                  2
                </Text>
              )}
            </View>
            <Text
              style={[
                styles.stepLabel,
                activeStep === 2 ? styles.stepLabelActive : styles.stepLabelInactive,
              ]}
            >
              Konfirmasi
            </Text>
          </Pressable>

          <View
            style={[styles.stepLine, activeStep >= 3 ? styles.stepLineActive : styles.stepLineInactive]}
          />

          <View style={styles.stepItem}>
            <View
              style={[
                styles.stepCircle,
                activeStep === 3 ? styles.stepCircleActive : styles.stepCircleInactive,
              ]}
            >
              <Text
                style={[
                  styles.stepNumber,
                  activeStep === 3 ? styles.stepNumberActive : styles.stepNumberInactive,
                ]}
              >
                3
              </Text>
            </View>
            <Text
              style={[
                styles.stepLabel,
                activeStep === 3 ? styles.stepLabelActive : styles.stepLabelInactive,
              ]}
            >
              Selesai
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* ══════════════════════════════════════════════════════
              TAHAP 1: PILIH PAKET NIMEWAVE CRYSTALL
             ══════════════════════════════════════════════════════ */}
          {activeStep === 1 && (
            <View style={styles.stepContainer}>
              {/* Kartu Ringkasan Saldo Token & Crystall */}
              <View style={styles.dualBalanceCard}>
                <View style={styles.dualBalanceCol}>
                  <View style={styles.dualBalanceLabelRow}>
                    <NimeWaveTokenIcon size={18} />
                    <Text style={styles.dualBalanceLabel}>Saldo Token Anda</Text>
                  </View>
                  <Text style={styles.dualBalanceValue}>{formatTokenAmount(tokenBalance)}</Text>
                  <Text style={styles.dualBalanceHint}>Didapat dari menonton anime</Text>
                </View>

                <View style={styles.dualBalanceDivider} />

                <View style={styles.dualBalanceCol}>
                  <View style={styles.dualBalanceLabelRow}>
                    <Image source={TOPUP_CRYSTAL} style={{ width: 18, height: 18 }} contentFit="contain" />
                    <Text style={styles.dualBalanceLabel}>NimeWave Crystall</Text>
                  </View>
                  <Text style={styles.dualBalanceValue}>{crystalBalance.toLocaleString("id-ID")}</Text>
                  <Text style={styles.dualBalanceHint}>1 Token = {TOKEN_TO_CRYSTAL_RATE} Crystall</Text>
                </View>
              </View>

              {/* Banner Penjelasan Sistem Token */}
              <View style={styles.heroNoticeCard}>
                <View style={styles.heroBadgeRow}>
                  <View style={styles.heroBadge}>
                    <Text style={styles.heroBadgeText}>PAKET NIMEWAVE CRYSTALL</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      setShowHistoryModal(true);
                    }}
                    style={styles.historyShortcutBtn}
                  >
                    <AppIcon name="history" size={13} color="#6C5CE7" />
                    <Text style={styles.historyShortcutText}>
                      Riwayat ({tokenHistory.length})
                    </Text>
                  </Pressable>
                </View>

                <Text style={styles.heroTitle}>Tukar Token ke NimeWave Crystall</Text>
                <Text style={styles.heroDesc}>
                  Kumpulkan Token NimeWave dari aktivitas menonton di aplikasi, lalu tukarkan menjadi
                  Paket NimeWave Crystall tanpa biaya apa pun.
                </Text>

                {/* Ketentuan Perolehan Token Menonton */}
                <View style={styles.earnRulesRow}>
                  <View style={styles.earnRuleChip}>
                    <NimeWaveTokenIcon size={13} />
                    <Text style={styles.earnRuleText}>
                      +{TOKEN_WATCH_RULES.WATCH_5MIN.tokens} / 5 menit nonton
                    </Text>
                  </View>
                  <View style={styles.earnRuleChip}>
                    <NimeWaveTokenIcon size={13} />
                    <Text style={styles.earnRuleText}>
                      +{TOKEN_WATCH_RULES.COMPLETE_EPISODE.tokens} / episode selesai
                    </Text>
                  </View>
                  <View style={styles.earnRuleChip}>
                    <NimeWaveTokenIcon size={13} />
                    <Text style={styles.earnRuleText}>
                      +{TOKEN_WATCH_RULES.COMPLETE_MOVIE.tokens} / film selesai
                    </Text>
                  </View>
                </View>
              </View>

              {/* Grid Paket NimeWave Crystall */}
              {isLoadingInitial ? (
                <View style={styles.loadingContainerInitial}>
                  <View style={styles.loadingHeaderRow}>
                    <ActivityIndicator size="small" color="#6C5CE7" />
                    <Text style={styles.loadingTextInitial}>
                      Memuat Paket NimeWave Crystall &amp; saldo akun...
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.packageGrid}>
                  {availablePackages
                    .filter((pkg) => pkg.active !== false)
                    .map((pkg) => {
                      const canAfford = tokenBalance >= pkg.tokenCost;
                      const isSelected = selectedPkg?.id === pkg.id;
                      return (
                        <Pressable
                          key={pkg.id}
                          accessibilityRole="button"
                          accessibilityLabel={`Paket NimeWave Crystall ${pkg.name}, ${pkg.amountFormatted} Crystall, butuh ${pkg.tokenCost} Token`}
                          onPress={() => handleSelectPackage(pkg)}
                          style={({ pressed }) => [
                            { width: cardWidth },
                            styles.packageCard,
                            isSelected && styles.packageCardSelected,
                            pressed && styles.cardPressed,
                          ]}
                        >
                          {pkg.tag ? (
                            <View
                              style={[
                                styles.tagBadge,
                                { borderColor: pkg.tagColor, backgroundColor: `${pkg.tagColor}22` },
                              ]}
                            >
                              <Text style={[styles.tagBadgeText, { color: pkg.tagColor }]}>
                                {pkg.tag}
                              </Text>
                            </View>
                          ) : null}

                          <View style={styles.crystalIconWrap}>
                            <Image
                              source={TOPUP_CRYSTAL}
                              style={styles.crystalIcon}
                              contentFit="contain"
                            />
                          </View>

                          <Text style={styles.packageNameText} numberOfLines={1}>
                            {pkg.name}
                          </Text>

                          <View style={styles.amountRow}>
                            <Text style={styles.amountNumber}>{pkg.amountFormatted}</Text>
                            <Text style={styles.amountUnit}>Crystall</Text>
                          </View>

                          <View style={[styles.pricePill, canAfford && styles.pricePillReady]}>
                            <NimeWaveTokenIcon size={14} />
                            <Text style={styles.priceText}>{pkg.tokenCostFormatted}</Text>
                          </View>

                          <Text style={[styles.affordHint, canAfford ? styles.affordHintReady : styles.affordHintNeed]}>
                            {canAfford
                              ? "Siap ditukar"
                              : `Kurang ${formatTokenAmount(pkg.tokenCost - tokenBalance)} Token`}
                          </Text>
                        </Pressable>
                      );
                    })}
                </View>
              )}

              <View style={styles.footerInfoBox}>
                <AppIcon name="information-outline" size={16} color="#71717A" />
                <Text style={styles.footerInfoText}>
                  Saldo Token dan NimeWave Crystall tersimpan otomatis ke akun Anda dan langsung
                  dapat digunakan untuk Gacha maupun Border Avatar.
                </Text>
              </View>
            </View>
          )}

          {/* ══════════════════════════════════════════════════════
              TAHAP 2: KONFIRMASI PENUKARAN TOKEN
             ══════════════════════════════════════════════════════ */}
          {activeStep === 2 && selectedPkg && (
            <View style={styles.stepContainer}>
              <View style={styles.summaryCard}>
                <View style={styles.summaryHeaderRow}>
                  <View style={styles.summaryTitleGroup}>
                    <NimeWaveTokenIcon size={20} />
                    <Text style={styles.summaryCardTitle}>Konfirmasi Penukaran Token</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      setActiveStep(1);
                    }}
                    style={styles.changePkgBtn}
                  >
                    <Text style={styles.changePkgBtnText}>Ganti Paket</Text>
                  </Pressable>
                </View>

                <View style={styles.exchangePreviewRow}>
                  <View style={styles.exchangeSideBox}>
                    <NimeWaveTokenIcon size={26} />
                    <Text style={styles.exchangeSideAmount}>
                      {formatTokenAmount(selectedTokenCost)}
                    </Text>
                    <Text style={styles.exchangeSideLabel}>Token NimeWave</Text>
                  </View>

                  <AppIcon name="arrow-right" size={22} color="#6C5CE7" />

                  <View style={styles.exchangeSideBox}>
                    <Image source={TOPUP_CRYSTAL} style={{ width: 28, height: 28 }} contentFit="contain" />
                    <Text style={styles.exchangeSideAmount}>{selectedPkg.amountFormatted}</Text>
                    <Text style={styles.exchangeSideLabel}>NimeWave Crystall</Text>
                  </View>
                </View>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Paket Pilihan</Text>
                  <Text style={styles.summaryValue}>
                    Paket NimeWave Crystall — {selectedPkg.name}
                  </Text>
                </View>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Saldo Token Saat Ini</Text>
                  <View style={styles.inlineIconVal}>
                    <NimeWaveTokenIcon size={14} />
                    <Text style={styles.summaryValue}>{formatTokenAmount(tokenBalance)} Token</Text>
                  </View>
                </View>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Biaya Penukaran</Text>
                  <View style={styles.inlineIconVal}>
                    <NimeWaveTokenIcon size={14} />
                    <Text style={styles.summaryValueHighlight}>
                      -{formatTokenAmount(selectedTokenCost)} Token
                    </Text>
                  </View>
                </View>

                <View style={styles.summaryDivider} />

                <View style={styles.summaryTotalRow}>
                  <Text style={styles.summaryTotalLabel}>
                    {hasEnoughTokens ? "Sisa Saldo Token" : "Kekurangan Token"}
                  </Text>
                  <Text
                    style={[
                      styles.summaryTotalValue,
                      !hasEnoughTokens && { color: "#EF4444" },
                    ]}
                  >
                    {hasEnoughTokens
                      ? `${formatTokenAmount(remainingTokensAfter)} Token`
                      : `Kurang ${formatTokenAmount(selectedTokenCost - tokenBalance)} Token`}
                  </Text>
                </View>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Saldo Crystall Setelah Tukar</Text>
                  <Text style={styles.summaryValueSuccess}>
                    {(crystalBalance + selectedPkg.amount).toLocaleString("id-ID")} Crystall
                  </Text>
                </View>
              </View>

              {!hasEnoughTokens ? (
                <View style={styles.insufficientBox}>
                  <AppIcon name="alert-circle-outline" size={20} color="#F59E0B" />
                  <Text style={styles.insufficientBoxText}>
                    Token Anda belum mencukupi untuk menukar paket ini. Tonton anime di NimeWave untuk
                    mendapatkan +{TOKEN_WATCH_RULES.WATCH_5MIN.tokens} Token tiap 5 menit dan +
                    {TOKEN_WATCH_RULES.COMPLETE_EPISODE.tokens} Token saat episode selesai.
                  </Text>
                </View>
              ) : null}

              <View style={styles.actionBtnWrap}>
                {hasEnoughTokens ? (
                  <Pressable
                    disabled={isExchanging}
                    onPress={handleExchangeNow}
                    style={({ pressed }) => [
                      styles.confirmActionBtn,
                      isExchanging && styles.confirmActionBtnDisabled,
                      pressed && styles.btnPressed,
                    ]}
                  >
                    {isExchanging ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <NimeWaveTokenIcon size={18} />
                    )}
                    <Text style={styles.confirmActionBtnText}>
                      {isExchanging ? "Menukar Token..." : "Tukar Token Sekarang"}
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      router.replace("/(tabs)" as never);
                    }}
                    style={({ pressed }) => [styles.confirmActionBtn, pressed && styles.btnPressed]}
                  >
                    <AppIcon name="play" size={18} color="#FFFFFF" />
                    <Text style={styles.confirmActionBtnText}>Tonton Anime untuk Dapat Token</Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => {
                    hapticLight();
                    setActiveStep(1);
                  }}
                  style={styles.cancelStepBtn}
                >
                  <Text style={styles.cancelStepBtnText}>← Kembali ke Pilih Paket</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* ══════════════════════════════════════════════════════
              TAHAP 3: PENUKARAN BERHASIL
             ══════════════════════════════════════════════════════ */}
          {activeStep === 3 && completedTx && (
            <View style={styles.stepContainer}>
              <View style={styles.statusMainCard}>
                <View style={styles.badgeSuccess}>
                  <AppIcon name="check-circle" size={14} color="#10B981" />
                  <Text style={styles.badgeSuccessText}>Penukaran Berhasil</Text>
                </View>

                <Text style={styles.statusHeroTitle}>
                  +{completedTx.crystalAmount.toLocaleString("id-ID")} NimeWave Crystall
                </Text>
                <Text style={styles.statusHeroSubtitle}>
                  Paket NimeWave Crystall ({completedTx.packageName}) telah langsung ditambahkan ke
                  saldo akun Anda.
                </Text>

                <View style={styles.summaryDivider} />

                <View style={styles.statusDetailGrid}>
                  <View style={styles.statusDetailRow}>
                    <Text style={styles.statusDetailLabel}>ID Penukaran</Text>
                    <Pressable
                      onPress={() => void handleCopyTxId(completedTx.id)}
                      style={styles.copyInlineBtn}
                    >
                      <Text style={styles.statusDetailValueBold}>{completedTx.id}</Text>
                      <AppIcon
                        name={copiedId ? "check" : "content-copy"}
                        size={13}
                        color="#6C5CE7"
                      />
                    </Pressable>
                  </View>

                  <View style={styles.statusDetailRow}>
                    <Text style={styles.statusDetailLabel}>Token Digunakan</Text>
                    <View style={styles.inlineIconVal}>
                      <NimeWaveTokenIcon size={14} />
                      <Text style={styles.statusDetailValue}>
                        {formatTokenAmount(completedTx.tokenCost ?? completedTx.totalPayment)} Token
                      </Text>
                    </View>
                  </View>

                  <View style={styles.statusDetailRow}>
                    <Text style={styles.statusDetailLabel}>Sisa Saldo Token</Text>
                    <Text style={styles.statusDetailValue}>{formatTokenAmount(tokenBalance)} Token</Text>
                  </View>

                  <View style={styles.statusDetailRow}>
                    <Text style={styles.statusDetailLabel}>Saldo NimeWave Crystall</Text>
                    <Text style={styles.summaryValueSuccess}>
                      {crystalBalance.toLocaleString("id-ID")} Crystall
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.actionBtnWrap}>
                <Pressable
                  onPress={handleReset}
                  style={({ pressed }) => [styles.confirmActionBtn, pressed && styles.btnPressed]}
                >
                  <AppIcon name="plus-circle-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.confirmActionBtnText}>Tukar Paket Lainnya</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    hapticLight();
                    router.back();
                  }}
                  style={styles.cancelStepBtn}
                >
                  <Text style={styles.cancelStepBtnText}>Kembali</Text>
                </Pressable>
              </View>
            </View>
          )}

          <View style={{ height: 48 }} />
        </ScrollView>

        {/* ─── MODAL RIWAYAT TOKEN & PENUKARAN ─── */}
        <Modal
          visible={showHistoryModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowHistoryModal(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={styles.modalTitleWrap}>
                  <NimeWaveTokenIcon size={20} />
                  <Text style={styles.modalTitleText}>Riwayat Token &amp; Penukaran</Text>
                </View>
                <Pressable
                  onPress={() => setShowHistoryModal(false)}
                  style={styles.modalCloseBtn}
                  hitSlop={10}
                >
                  <AppIcon name="close" size={20} color="#A1A1AA" />
                </Pressable>
              </View>

              <ScrollView style={styles.modalListScroll} showsVerticalScrollIndicator={false}>
                {tokenHistory.length === 0 ? (
                  <View style={styles.modalEmptyWrap}>
                    <Text style={styles.modalEmptyText}>
                      Belum ada riwayat Token. Tonton anime untuk mulai mengumpulkan Token!
                    </Text>
                  </View>
                ) : (
                  tokenHistory.map((item) => {
                    const isEarn = item.kind === "earn";
                    return (
                      <View key={item.id} style={styles.historyItemCard}>
                        <View style={styles.historyItemTop}>
                          <View style={styles.inlineIconVal}>
                            <NimeWaveTokenIcon size={14} />
                            <Text style={styles.historyItemId}>{item.id}</Text>
                          </View>
                          <Text
                            style={[
                              styles.historyDeltaBadge,
                              isEarn ? styles.historyDeltaEarn : styles.historyDeltaExchange,
                            ]}
                          >
                            {isEarn ? `+${item.tokenDelta}` : `${item.tokenDelta}`} Token
                          </Text>
                        </View>
                        <Text style={styles.historyItemPkg}>{item.description}</Text>
                        <Text style={styles.historyItemDate}>
                          {new Date(item.createdAt).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </Text>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0B0C10",
  },
  safeContainer: {
    flex: 1,
  },
  btnPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.98 }],
  },
  cardPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 10,
    gap: 8,
  },
  backBtn: {
    padding: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  titleWrap: {
    flex: 1,
  },
  titleText: {
    fontFamily: "Nunito-Black",
    fontSize: 19,
    color: "#F4F4F6",
    letterSpacing: -0.3,
  },
  headerBalancesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  tokenPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "#151822",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  tokenPillText: {
    fontFamily: "Nunito-Black",
    fontSize: 12,
    color: "#F4F4F6",
  },
  balancePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "#151822",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  balancePillIcon: {
    width: 16,
    height: 16,
  },
  balancePillText: {
    fontFamily: "Nunito-Black",
    fontSize: 12,
    color: "#F4F4F6",
  },
  stepIndicatorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "rgba(9, 9, 11, 0.75)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.08)",
  },
  stepItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  stepItemDisabled: {
    opacity: 0.45,
  },
  stepCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  stepCircleActive: {
    backgroundColor: "#6C5CE7",
  },
  stepCircleDone: {
    backgroundColor: "#10B981",
  },
  stepCircleInactive: {
    backgroundColor: "rgba(255, 255, 255, 0.12)",
  },
  stepNumber: {
    fontFamily: "Nunito-Black",
    fontSize: 11,
  },
  stepNumberActive: {
    color: "#F4F4F6",
  },
  stepNumberInactive: {
    color: "#A1A1AA",
  },
  stepLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
  },
  stepLabelActive: {
    color: "#6C5CE7",
  },
  stepLabelInactive: {
    color: "#71717A",
  },
  stepLine: {
    flex: 1,
    height: 2,
    marginHorizontal: 8,
    borderRadius: 1,
  },
  stepLineActive: {
    backgroundColor: "#6C5CE7",
  },
  stepLineInactive: {
    backgroundColor: "rgba(255, 255, 255, 0.1)",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 16,
  },
  stepContainer: {
    gap: 14,
  },
  dualBalanceCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 16,
    backgroundColor: "rgba(20, 20, 24, 0.90)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  dualBalanceCol: {
    flex: 1,
    gap: 4,
  },
  dualBalanceLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dualBalanceLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#E4E4E7",
  },
  dualBalanceValue: {
    fontFamily: "Nunito-Black",
    fontSize: 22,
    color: "#F4F4F6",
  },
  dualBalanceHint: {
    fontFamily: "Nunito-Regular",
    fontSize: 10.5,
    color: "#71717A",
  },
  dualBalanceDivider: {
    width: 1,
    height: 46,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    marginHorizontal: 12,
  },
  heroNoticeCard: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: "rgba(20, 20, 24, 0.88)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
    gap: 8,
  },
  heroBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: "rgba(108, 92, 231, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(255, 83, 119, 0.42)",
  },
  heroBadgeText: {
    fontFamily: "Nunito-Black",
    fontSize: 9.5,
    color: "#6C5CE7",
    letterSpacing: 0.6,
  },
  historyShortcutBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "#1B1F2B",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  historyShortcutText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#E4E4E7",
  },
  heroTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 17,
    color: "#F4F4F6",
  },
  heroDesc: {
    fontFamily: "Nunito-Regular",
    fontSize: 12,
    lineHeight: 17,
    color: "#A1A1AA",
  },
  earnRulesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },
  earnRuleChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  earnRuleText: {
    fontFamily: "Nunito-Bold",
    fontSize: 10.5,
    color: "#E4E4E7",
  },
  loadingContainerInitial: {
    padding: 20,
    alignItems: "center",
  },
  loadingHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  loadingTextInitial: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 12.5,
    color: "#A1A1AA",
  },
  packageGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  packageCard: {
    borderRadius: 16,
    padding: 14,
    backgroundColor: "rgba(20, 20, 24, 0.90)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
    alignItems: "center",
    gap: 6,
    position: "relative",
  },
  packageCardSelected: {
    borderColor: "#6C5CE7",
    backgroundColor: "rgba(108, 92, 231, 0.14)",
  },
  tagBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  tagBadgeText: {
    fontFamily: "Nunito-Black",
    fontSize: 8.5,
    letterSpacing: 0.4,
  },
  crystalIconWrap: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  crystalIcon: {
    width: 42,
    height: 42,
  },
  packageNameText: {
    fontFamily: "Nunito-Bold",
    fontSize: 13,
    color: "#E4E4E7",
  },
  amountRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
  },
  amountNumber: {
    fontFamily: "Nunito-Black",
    fontSize: 18,
    color: "#F4F4F6",
  },
  amountUnit: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#6C5CE7",
  },
  pricePill: {
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  pricePillReady: {
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    borderColor: "#6C5CE7",
  },
  priceText: {
    fontFamily: "Nunito-ExtraBold",
    fontSize: 12,
    color: "#F4F4F6",
  },
  affordHint: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 10,
  },
  affordHintReady: {
    color: "#10B981",
  },
  affordHintNeed: {
    color: "#71717A",
  },
  footerInfoBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(20, 20, 24, 0.72)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  footerInfoText: {
    flex: 1,
    fontFamily: "Nunito-Regular",
    fontSize: 11.5,
    lineHeight: 16,
    color: "#71717A",
  },
  summaryCard: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: "rgba(20, 20, 24, 0.92)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    gap: 10,
  },
  summaryHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  summaryTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  summaryCardTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 15,
    color: "#F4F4F6",
  },
  changePkgBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(108, 92, 231, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(255, 83, 119, 0.35)",
  },
  changePkgBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#6C5CE7",
  },
  exchangePreviewRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: "rgba(9, 9, 11, 0.78)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
    marginVertical: 4,
  },
  exchangeSideBox: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  exchangeSideAmount: {
    fontFamily: "Nunito-Black",
    fontSize: 18,
    color: "#F4F4F6",
  },
  exchangeSideLabel: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 11,
    color: "#A1A1AA",
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  summaryLabel: {
    fontFamily: "Nunito-Regular",
    fontSize: 12.5,
    color: "#A1A1AA",
  },
  summaryValue: {
    fontFamily: "Nunito-Bold",
    fontSize: 12.5,
    color: "#F4F4F6",
  },
  summaryValueHighlight: {
    fontFamily: "Nunito-Black",
    fontSize: 13,
    color: "#6C5CE7",
  },
  summaryValueSuccess: {
    fontFamily: "Nunito-Black",
    fontSize: 13,
    color: "#10B981",
  },
  inlineIconVal: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    marginVertical: 4,
  },
  summaryTotalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  summaryTotalLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 13.5,
    color: "#F4F4F6",
  },
  summaryTotalValue: {
    fontFamily: "Nunito-Black",
    fontSize: 15,
    color: "#6C5CE7",
  },
  insufficientBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "rgba(245, 158, 11, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.30)",
  },
  insufficientBoxText: {
    flex: 1,
    fontFamily: "Nunito-SemiBold",
    fontSize: 12,
    lineHeight: 17,
    color: "#FDE68A",
  },
  actionBtnWrap: {
    gap: 10,
  },
  confirmActionBtn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: "#6C5CE7",
    borderWidth: 1,
    borderColor: "#6C5CE7",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  confirmActionBtnDisabled: {
    opacity: 0.55,
  },
  confirmActionBtnText: {
    fontFamily: "Nunito-Black",
    fontSize: 14,
    color: "#F4F4F6",
  },
  cancelStepBtn: {
    alignItems: "center",
    paddingVertical: 10,
  },
  cancelStepBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12.5,
    color: "#A1A1AA",
  },
  statusMainCard: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: "rgba(20, 20, 24, 0.94)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.35)",
    alignItems: "center",
    gap: 10,
  },
  badgeSuccess: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "rgba(16, 185, 129, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.35)",
  },
  badgeSuccessText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: "#10B981",
  },
  statusHeroTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 22,
    color: "#F4F4F6",
    textAlign: "center",
  },
  statusHeroSubtitle: {
    fontFamily: "Nunito-Regular",
    fontSize: 12.5,
    lineHeight: 18,
    color: "#A1A1AA",
    textAlign: "center",
  },
  statusDetailGrid: {
    width: "100%",
    gap: 8,
  },
  statusDetailRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  statusDetailLabel: {
    fontFamily: "Nunito-Regular",
    fontSize: 12,
    color: "#71717A",
  },
  statusDetailValue: {
    fontFamily: "Nunito-Bold",
    fontSize: 12.5,
    color: "#F4F4F6",
  },
  statusDetailValueBold: {
    fontFamily: "Nunito-Black",
    fontSize: 12.5,
    color: "#6C5CE7",
  },
  copyInlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.72)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "80%",
    backgroundColor: "#151822",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    padding: 16,
    gap: 12,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modalTitleText: {
    fontFamily: "Nunito-Black",
    fontSize: 15,
    color: "#F4F4F6",
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalListScroll: {
    maxHeight: 380,
  },
  modalEmptyWrap: {
    paddingVertical: 28,
    alignItems: "center",
  },
  modalEmptyText: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 12.5,
    color: "#71717A",
    textAlign: "center",
  },
  historyItemCard: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(9, 9, 11, 0.75)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    marginBottom: 8,
    gap: 4,
  },
  historyItemTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  historyItemId: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#A1A1AA",
  },
  historyDeltaBadge: {
    fontFamily: "Nunito-Black",
    fontSize: 11.5,
  },
  historyDeltaEarn: {
    color: "#10B981",
  },
  historyDeltaExchange: {
    color: "#6C5CE7",
  },
  historyItemPkg: {
    fontFamily: "Nunito-Bold",
    fontSize: 12.5,
    color: "#F4F4F6",
  },
  historyItemDate: {
    fontFamily: "Nunito-Regular",
    fontSize: 10.5,
    color: "#71717A",
  },
});
