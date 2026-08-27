"use client";
import React, { useState, useEffect } from "react";
import axios from "axios";
import { API_BASE } from "@/lib/api";
import type { TabId } from "@/types/play";

// ── Props ───────────────────────────────────────────────────────────────────
interface EarnHubProps {
  token: string | null;
  userId: string;
  /** Switch the active panel tab and ensure the panel is visible */
  onNavigate: (tab: TabId) => void;
}

// ── API shapes (loose — defensive access only) ──────────────────────────────
interface StakingStatus {
  staking_active: boolean;
  total_accrued: number;
  slots_used: number;
  slots_total: number;
}

interface ReferralCode {
  code: string;
  total_uses: number;
  share_link?: string;
}

// ── Main component ───────────────────────────────────────────────────────────
export default function EarnHub({ token, userId: _userId, onNavigate }: EarnHubProps) {
  const [stakingStatus, setStakingStatus] = useState<StakingStatus | null>(null);
  const [referralData, setReferralData] = useState<ReferralCode | null>(null);
  const [copied, setCopied] = useState(false);

  // Defensive: fetch axolotito staking summary
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    axios
      .get(`${API_BASE}/staking/status`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        if (!cancelled && res.data) setStakingStatus(res.data as StakingStatus);
      })
      .catch(() => {
        // silent — endpoint may not be available yet
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Defensive: fetch referral code inline (no separate UI surface for referrals)
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    axios
      .get(`${API_BASE}/referrals/code`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        if (!cancelled && res.data?.code) setReferralData(res.data as ReferralCode);
      })
      .catch(() => {
        // silent — defensive
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Fire the event that LunarFloating (always mounted) listens to
  const openLunarSheet = () => {
    window.dispatchEvent(new Event("open-lunar-sheet"));
  };

  const copyReferralLink = () => {
    if (!referralData?.code) return;
    const link = referralData.share_link || `https://axolot.to/join/${referralData.code}`;
    navigator.clipboard.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  // ── Live badge values ────────────────────────────────────────────────────
  const axoFrjPending =
    stakingStatus && stakingStatus.total_accrued > 0.001
      ? `${stakingStatus.total_accrued.toFixed(2)} FRJ por reclamar`
      : stakingStatus && !stakingStatus.staking_active
      ? "Juega hoy para activar"
      : null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="text-center pb-1">
        <h2 className="text-xl font-black text-amber-400 uppercase tracking-widest leading-tight">
          Gana FRJ
        </h2>
        <p className="text-[10px] text-slate-600 font-bold mt-1 leading-snug max-w-sm mx-auto">
          Recompensas de participacion en el juego &mdash; FRJ es un recurso interno sin valor monetario externo
        </p>
      </div>

      {/* Card grid — 1 col on mobile, 2 on sm+ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* ── 1. Staking de Axolotitos ── */}
        <EarnCard
          emoji="🛏️"
          title="Staking de Axolotitos"
          description="Tus axolotitos generan FRJ mientras descansan en la cueva. Juega al menos 1 partida al dia para mantenerlo activo."
          badge={axoFrjPending ?? undefined}
          badgeVariant={
            stakingStatus && stakingStatus.total_accrued > 0.001 ? "highlight" : "muted"
          }
          onAction={() => onNavigate("santuario")}
          actionLabel="Ir al Santuario"
          gradientFrom="from-rose-900/30"
          gradientTo="to-pink-900/20"
          borderColor="border-rose-500/30"
          hoverBorder="hover:border-rose-400/50"
        />

        {/* ── 2. Staking de Tablas ── */}
        <EarnCard
          emoji="🃏"
          title="Staking de Tablas"
          description="Tus tablas generan FRJ por hora segun la rareza de sus 16 cartas — las cartas raras generan mas recompensas."
          onAction={() => onNavigate("tablas")}
          actionLabel="Ver mis Tablas"
          gradientFrom="from-indigo-900/30"
          gradientTo="to-blue-900/20"
          borderColor="border-indigo-500/30"
          hoverBorder="hover:border-indigo-400/50"
        />

        {/* ── 3. Racha Lunar (daily claim) ── */}
        <EarnCard
          emoji="📅"
          title="Racha Lunar"
          description="Reclama tu recompensa del ciclo lunar cada dia — el dia 7 te cae una capsula de coleccion como recompensa especial."
          onAction={openLunarSheet}
          actionLabel="Reclamar hoy"
          gradientFrom="from-purple-900/30"
          gradientTo="to-violet-900/20"
          borderColor="border-purple-500/30"
          hoverBorder="hover:border-purple-400/50"
        />

        {/* ── 4. Ganar partidas ── */}
        <EarnCard
          emoji="🏆"
          title="Ganar Partidas"
          description="Gana partidas en modo solitario y multijugador. El jackpot acumulado cae cuando la sala esta llena."
          onAction={() => onNavigate("jugar")}
          actionLabel="Ir a Jugar"
          gradientFrom="from-amber-900/30"
          gradientTo="to-orange-900/20"
          borderColor="border-amber-500/30"
          hoverBorder="hover:border-amber-400/50"
        />

        {/* ── 5. Referidos ── */}
        <EarnCard
          emoji="🤝"
          title="Programa de Referidos"
          description="Invita amigos y gana FRJ por hitos cuando se unan al juego. El primer FRJ de tu amigo tambien te da recompensa."
          badge={referralData?.code ?? undefined}
          badgeVariant="code"
          badgeAction={referralData?.code ? copyReferralLink : undefined}
          badgeActionLabel={copied ? "Copiado!" : "Copiar link"}
          onAction={() => onNavigate("amigos")}
          actionLabel="Ver mis Referidos"
          gradientFrom="from-teal-900/30"
          gradientTo="to-emerald-900/20"
          borderColor="border-teal-500/30"
          hoverBorder="hover:border-teal-400/50"
        />

        {/* ── 6. Modo Espectador — Proximamente ── */}
        <EarnCard
          emoji="👀"
          title="Modo Espectador"
          description="Mira partidas en curso y gana fragmentos de recompensa. Acumula para desbloquear tu primer huevo gratis."
          onAction={() => {}}
          actionLabel="Proximamente"
          disabled
          gradientFrom="from-slate-900/30"
          gradientTo="to-slate-900/20"
          borderColor="border-slate-700/30"
          hoverBorder=""
        />
      </div>
    </div>
  );
}

// ── EarnCard — sub-component ─────────────────────────────────────────────────
interface EarnCardProps {
  emoji: string;
  title: string;
  description: string;
  badge?: string;
  /** "highlight" = amber glow, "muted" = slate, "code" = monospace teal block */
  badgeVariant?: "highlight" | "muted" | "code";
  badgeAction?: () => void;
  badgeActionLabel?: string;
  onAction: () => void;
  actionLabel: string;
  disabled?: boolean;
  gradientFrom: string;
  gradientTo: string;
  borderColor: string;
  hoverBorder: string;
}

function EarnCard({
  emoji,
  title,
  description,
  badge,
  badgeVariant = "muted",
  badgeAction,
  badgeActionLabel,
  onAction,
  actionLabel,
  disabled = false,
  gradientFrom,
  gradientTo,
  borderColor,
  hoverBorder,
}: EarnCardProps) {
  const badgeClass =
    badgeVariant === "highlight"
      ? "bg-amber-900/40 border-amber-500/30 text-amber-400"
      : badgeVariant === "code"
      ? "bg-teal-900/40 border-teal-500/30 text-teal-300 font-mono"
      : "bg-slate-800/60 border-slate-700/30 text-slate-400";

  return (
    <div
      className={`relative flex flex-col gap-3 rounded-2xl border p-4 bg-gradient-to-br ${gradientFrom} ${gradientTo} ${borderColor} ${hoverBorder} transition-all ${
        disabled ? "opacity-50" : ""
      }`}
    >
      {/* Title row */}
      <div className="flex items-center gap-2">
        <span className="text-2xl leading-none select-none" aria-hidden="true">
          {emoji}
        </span>
        <h3 className="font-black text-sm text-white uppercase tracking-tight leading-tight flex-1">
          {title}
        </h3>
        {disabled && (
          <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest bg-slate-800/60 px-2 py-0.5 rounded-full border border-slate-700/30 shrink-0">
            Pronto
          </span>
        )}
      </div>

      {/* Description */}
      <p className="text-[11px] text-slate-400 leading-relaxed flex-1">{description}</p>

      {/* Live badge / referral code */}
      {badge && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${badgeClass}`}
        >
          <span
            className={`text-xs font-bold flex-1 truncate ${
              badgeVariant === "code" ? "tracking-widest text-sm" : ""
            }`}
          >
            {badge}
          </span>
          {badgeAction && badgeActionLabel && (
            <button
              onClick={badgeAction}
              className="text-[9px] font-black uppercase tracking-wider bg-teal-600/30 hover:bg-teal-600/60 border border-teal-500/30 px-2 py-1 rounded-lg transition-all shrink-0"
              aria-label={badgeActionLabel}
            >
              {badgeActionLabel}
            </button>
          )}
        </div>
      )}

      {/* CTA */}
      <button
        onClick={onAction}
        disabled={disabled}
        className={`w-full py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all active:scale-95 ${
          disabled
            ? "bg-slate-800/40 text-slate-600 cursor-not-allowed"
            : "bg-white/10 hover:bg-white/20 text-white border border-white/10 hover:border-white/20"
        }`}
        aria-label={actionLabel}
      >
        {actionLabel}
      </button>
    </div>
  );
}
