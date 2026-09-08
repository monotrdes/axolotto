"use client";

import React, { useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { X, CheckCircle, Clock, Truck, Package } from 'lucide-react';
import { API_BASE } from '@/lib/api';
import HoldButton from '@/components/ui/HoldButton';
import { isStoreChannel } from '@/lib/storeChannel';

// ── Types ────────────────────────────────────────────────────────────────────

export interface EditionInfo {
  id: number;
  name: string;
  description?: string;
  edition_cap: number;
  claimed_count: number;
  is_active: boolean;
}

interface ClaimResult {
  claim_id?: number | string;
  id?: number | string;
  edition_number?: number;
  status?: string;
}

export interface BurnCeremonyProps {
  token: string | null;
  edition: EditionInfo | null;
  /** If a pending claim already exists (from API), jump directly to step 3 */
  initialClaimId?: number | string | null;
  onClose: () => void;
}

type BurnStep = 1 | 2 | 3;
type BurnPhase = 'idle' | 'burning' | 'reveal';

interface ShippingForm {
  nombre: string;
  calle: string;
  colonia: string;
  cp: string;
  ciudad: string;
  estado: string;
  telefono: string;
}

const EMPTY_FORM: ShippingForm = {
  nombre: '', calle: '', colonia: '', cp: '', ciudad: '', estado: '', telefono: '',
};

const FORM_FIELDS: { key: keyof ShippingForm; label: string; placeholder: string; type?: string }[] = [
  { key: 'nombre',   label: 'Nombre completo',  placeholder: 'Juan García López' },
  { key: 'calle',    label: 'Calle y número',    placeholder: 'Av. Insurgentes 1234' },
  { key: 'colonia',  label: 'Colonia',            placeholder: 'Roma Norte' },
  { key: 'cp',       label: 'Código postal',      placeholder: '06600', type: 'text' },
  { key: 'ciudad',   label: 'Ciudad',             placeholder: 'Ciudad de México' },
  { key: 'estado',   label: 'Estado',             placeholder: 'CDMX' },
  { key: 'telefono', label: 'Teléfono',           placeholder: '+52 55 0000 0000', type: 'tel' },
];

const TIMELINE = [
  { label: 'Confirmado',  Icon: CheckCircle, active: true  },
  { label: 'Imprimiendo', Icon: Clock,       active: false },
  { label: 'Enviado',     Icon: Truck,       active: false },
  { label: 'Entregado',   Icon: Package,     active: false },
] as const;

// ── Keyframes (self-contained; no globals.css dependency) ────────────────────

const BURN_STYLES = `
  @keyframes axo-burn-card {
    0%   { opacity:1; filter:none; transform:scale(1) translateY(0); }
    40%  { opacity:.85; filter:drop-shadow(0 0 6px #f97316) brightness(1.6); transform:scale(1.08) translateY(-2px); }
    100% { opacity:0; filter:drop-shadow(0 0 14px #dc2626) brightness(.4); transform:scale(.55) translateY(-18px); }
  }
  @keyframes axo-reveal-num {
    0%   { opacity:0; transform:scale(.5) translateY(18px); }
    65%  { opacity:1; transform:scale(1.08) translateY(-4px); }
    100% { opacity:1; transform:scale(1) translateY(0); }
  }
  @keyframes axo-trophy-pop {
    0%   { opacity:0; transform:scale(.3) rotate(-12deg); }
    70%  { opacity:1; transform:scale(1.18) rotate(6deg); }
    100% { opacity:1; transform:scale(1) rotate(0deg); }
  }
  .axo-burn-card  { animation: axo-burn-card  1.4s ease-in forwards; }
  .axo-reveal-num { animation: axo-reveal-num  .8s cubic-bezier(.175,.885,.32,1.275) forwards; }
  .axo-trophy-pop { animation: axo-trophy-pop  .6s cubic-bezier(.175,.885,.32,1.275) .35s both; }
`;

// ── Component ────────────────────────────────────────────────────────────────

export default function BurnCeremony({
  token,
  edition,
  initialClaimId,
  onClose,
}: BurnCeremonyProps) {
  const [step, setStep]           = useState<BurnStep>(initialClaimId ? 3 : 1);
  const [confirmText, setConfirmText] = useState('');
  const [burnPhase, setBurnPhase] = useState<BurnPhase>('idle');
  const [burning, setBurning]     = useState(false);
  const [claimResult, setClaimResult] = useState<ClaimResult | null>(null);
  const [claimId, setClaimId]     = useState<number | string | null>(initialClaimId ?? null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [showCloseWarning, setShowCloseWarning] = useState(false);

  const [form, setForm]           = useState<ShippingForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const canProceed = confirmText.trim().toUpperCase() === 'QUEMAR';

  const editionNumber = claimResult?.edition_number ?? ((edition?.claimed_count ?? 0) + 1);
  const editionCap    = edition?.edition_cap ?? 100;

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleBurnConfirm = useCallback(async () => {
    if (!edition || burning) return;
    setBurning(true);
    setBurnPhase('burning');
    setClaimError(null);
    try {
      const res = await axios.post(
        `${API_BASE}/collection/claim`,
        { edition_id: edition.id },
        { headers },
      );
      const data: ClaimResult = res.data ?? {};
      const newId = data.claim_id ?? data.id ?? null;
      setClaimResult(data);
      if (newId != null) {
        setClaimId(newId);
      }
      setTimeout(() => {
        setBurnPhase('reveal');
        setBurning(false);
      }, 1500);
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail
        ?? 'Error al procesar el reclamo. Intenta de nuevo.';
      setClaimError(msg);
      setBurnPhase('idle');
      setBurning(false);
    }
  }, [edition, burning, headers]);

  const handleSubmitShipping = useCallback(async () => {
    for (const { key } of FORM_FIELDS) {
      if (!form[key].trim()) {
        setFormError('Por favor completa todos los campos.');
        return;
      }
    }
    if (!claimId) {
      setFormError('No se encontró el ID del reclamo.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      await axios.post(
        `${API_BASE}/collection/claim/${claimId}/shipping`,
        form,
        { headers },
      );
      setSubmitted(true);
    } catch (e: unknown) {
      setFormError(
        (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail
        ?? 'Error al guardar la dirección. Intenta de nuevo.',
      );
    } finally {
      setSubmitting(false);
    }
  }, [form, claimId, headers]);

  const handleClose = useCallback(() => {
    const claimInProgress = claimId != null;
    if (claimInProgress && !submitted) {
      setShowCloseWarning(true);
    } else {
      onClose();
    }
  }, [claimId, submitted, onClose]);

  const updateField = useCallback((key: keyof ShippingForm, value: string) => {
    setForm(prev => ({ ...prev, [key]: value }));
  }, []);

  // ── SSR guard ─────────────────────────────────────────────────────────────

  if (typeof window === 'undefined') return null;

  // ── Canal tienda — canje físico fuera de la app (política de tienda) ──────

  if (isStoreChannel()) {
    return createPortal(
      <div
        className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/80 backdrop-blur-md p-6"
        role="dialog"
        aria-modal="true"
        aria-label="Canje físico no disponible en esta versión"
      >
        <div className="relative w-full max-w-sm bg-[#07071a] border border-amber-500/30 rounded-[2rem] p-8 text-center shadow-[0_0_60px_rgba(251,191,36,0.12)]">
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="absolute top-4 right-4 text-slate-500 hover:text-white p-1.5 rounded-xl hover:bg-white/5 transition-all"
          >
            <X size={17} />
          </button>
          <div className="text-6xl mb-4 select-none" aria-hidden="true">🏆</div>
          <h2 className="text-white font-black text-lg mb-3 leading-snug">
            Tu colección está completa
          </h2>
          <p className="text-amber-300 text-sm font-medium leading-relaxed mb-4 select-text">
            Canjea tu pieza física en axolot.to desde tu navegador
          </p>
          <a
            href="https://axolot.to/play"
            className="text-amber-400 text-sm underline hover:text-amber-300 transition-colors select-text"
            target="_blank"
            rel="noopener noreferrer"
          >
            axolot.to/play
          </a>
        </div>
      </div>,
      document.body,
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return createPortal(
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/90 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ceremonia de colección completa"
    >
      <style>{BURN_STYLES}</style>

      {/* Close-warning dialog */}
      {showCloseWarning && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-amber-500/50 rounded-2xl p-6 max-w-sm w-full text-center shadow-[0_0_40px_rgba(251,191,36,0.15)]">
            <p className="text-amber-400 font-black text-base mb-2">Tu reclamo sigue activo</p>
            <p className="text-slate-300 text-sm mb-5 leading-relaxed">
              El reclamo #{claimId} ya fue registrado. Puedes completar la dirección de
              envío después — reabre el álbum y haz clic en{' '}
              <span className="text-amber-300 font-bold">"Completar datos de envío"</span>.
            </p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => setShowCloseWarning(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-sm font-bold hover:bg-slate-700 transition-all"
              >
                Seguir aquí
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-black text-sm font-black transition-all active:scale-95"
              >
                Cerrar de todos modos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main panel */}
      <div className="relative w-full max-w-lg bg-[#07071a] border border-amber-500/25 rounded-[2rem] overflow-hidden shadow-[0_0_80px_rgba(251,191,36,0.15)]">
        <div className="absolute inset-0 rounded-[2rem] pointer-events-none" style={{ boxShadow: 'inset 0 0 60px rgba(251,191,36,0.04)' }} aria-hidden="true" />

        {/* ── Header ── */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-white/5">
          <div>
            <p className="text-[9px] font-black uppercase tracking-widest text-amber-400/60">
              Edición Física Limitada
            </p>
            <h2 className="text-lg font-black text-white leading-tight">
              {step === 1 && 'Ceremonia de Coleccionista'}
              {step === 2 && burnPhase !== 'reveal' && 'Iniciando la Quema'}
              {step === 2 && burnPhase === 'reveal' && '¡Bienvenido al Club!'}
              {step === 3 && 'Datos de Envío'}
            </h2>
          </div>
          <button
            onClick={handleClose}
            aria-label="Cerrar ceremonia"
            className="text-slate-500 hover:text-white p-1.5 rounded-xl hover:bg-white/5 transition-all"
          >
            <X size={17} />
          </button>
        </div>

        {/* ═══════════════════════════════════════════════════
            PASO 1 — Confirmación
        ══════════════════════════════════════════════════ */}
        {step === 1 && (
          <div className="p-6 flex flex-col gap-5">
            {/* What happens */}
            <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <span className="text-3xl select-none" aria-hidden="true">🔥</span>
                <div>
                  <p className="font-black text-white text-sm leading-snug">
                    Quemarás 1 copia de cada una de tus 54 cartas
                  </p>
                  <p className="text-slate-400 text-xs mt-1 leading-relaxed">
                    Tus cartas foil sobreviven si tienes una copia normal — el server
                    quema primero las copias no brillantes.
                  </p>
                </div>
              </div>
              <div className="border-t border-white/5 pt-3 flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <span className="text-purple-400 select-none" aria-hidden="true">🏺</span>
                  <span>
                    Pieza física 3D numerada impresa por{' '}
                    <strong className="text-white">Tridyland</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <span className="text-amber-400 select-none" aria-hidden="true">🏆</span>
                  <span>
                    Carta trofeo{' '}
                    <strong className="text-white">#55 "El Coleccionista"</strong>{' '}
                    <span className="text-purple-300">(Mítica)</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Edition info */}
            {edition && (
              <div className="bg-amber-400/5 border border-amber-400/20 rounded-2xl p-4">
                <p className="text-[9px] font-black uppercase tracking-widest text-amber-400/50 mb-1.5">
                  {edition.name}
                </p>
                <div className="flex items-end justify-between">
                  <p className="text-amber-300 font-black text-2xl leading-none">
                    #{edition.claimed_count + 1}
                    <span className="text-sm text-amber-400/50 ml-1">/ {edition.edition_cap}</span>
                  </p>
                  <p className="text-xs text-slate-500">{edition.claimed_count} ya reclamadas</p>
                </div>
                {edition.description && (
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">{edition.description}</p>
                )}
              </div>
            )}

            {/* Type-to-confirm */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="burn-confirm-input"
                className="text-xs font-black text-slate-400 uppercase tracking-wider"
              >
                Escribe <span className="text-amber-400">"QUEMAR"</span> para continuar
              </label>
              <input
                id="burn-confirm-input"
                type="text"
                value={confirmText}
                onChange={e => setConfirmText(e.target.value)}
                placeholder="QUEMAR"
                autoComplete="off"
                className="w-full bg-slate-900/80 border border-slate-700 rounded-xl px-4 py-2.5 text-white font-bold text-sm focus:outline-none focus:border-amber-500/60 transition-colors placeholder:text-slate-700"
              />
            </div>

            <button
              disabled={!canProceed}
              onClick={() => setStep(2)}
              className={`w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider transition-all ${
                canProceed
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black shadow-[0_0_24px_rgba(251,191,36,0.25)] active:scale-95'
                  : 'bg-slate-800 text-slate-600 cursor-not-allowed'
              }`}
            >
              Continuar
            </button>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════
            PASO 2a — La Quema (hold + animation)
        ══════════════════════════════════════════════════ */}
        {step === 2 && burnPhase !== 'reveal' && (
          <div className="p-6 flex flex-col items-center gap-6">
            {/* Mini card grid — 54 cards */}
            <div
              className="grid gap-0.5"
              style={{ gridTemplateColumns: 'repeat(9, 1fr)', width: '100%', maxWidth: 360 }}
              aria-hidden="true"
            >
              {Array.from({ length: 54 }, (_, i) => (
                <div
                  key={i}
                  className={`h-7 bg-slate-800/80 border border-slate-700/60 rounded-[3px] flex items-center justify-center text-[7px] text-slate-600 select-none font-mono ${
                    burnPhase === 'burning' ? 'axo-burn-card' : ''
                  }`}
                  style={
                    burnPhase === 'burning'
                      ? { animationDelay: `${(i % 9) * 0.025 + Math.floor(i / 9) * 0.045}s` }
                      : undefined
                  }
                >
                  {i + 1}
                </div>
              ))}
            </div>

            {claimError && (
              <p className="text-red-400 text-xs text-center font-bold bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2 w-full">
                {claimError}
              </p>
            )}

            <div className="flex flex-col items-center gap-2 w-full">
              <HoldButton
                onConfirm={handleBurnConfirm}
                label="Mantén para quemar"
                sublabel="Mantén presionado 2 segundos"
                duration={2000}
                variant="danger"
                disabled={burning || burnPhase === 'burning'}
                className="w-full"
              />
              <p className="text-[9px] text-slate-500 text-center">
                Esta acción es irreversible. Tus cartas foil sobreviven si tienes copia normal.
              </p>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════
            PASO 2b — Reveal dramático
        ══════════════════════════════════════════════════ */}
        {step === 2 && burnPhase === 'reveal' && (
          <div className="p-8 flex flex-col items-center gap-6 text-center">
            <div
              className="axo-trophy-pop text-8xl select-none leading-none"
              aria-hidden="true"
            >
              🏆
            </div>

            <div className="axo-reveal-num flex flex-col items-center gap-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-amber-400/60">
                Tu Número de Edición
              </p>
              <p
                className="text-6xl font-black leading-none"
                style={{
                  background: 'linear-gradient(135deg,#fbbf24,#f472b6,#c084fc)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                #{editionNumber}
              </p>
              <p className="text-slate-400 text-sm">de {editionCap} piezas</p>
            </div>

            <div
              className="axo-reveal-num"
              style={{ animationDelay: '0.25s' }}
            >
              <p className="text-xs text-slate-500 mb-2">Has recibido en tu inventario:</p>
              <div className="bg-purple-500/10 border border-purple-400/30 rounded-2xl px-5 py-3 inline-flex items-center gap-3">
                <span className="text-3xl select-none" aria-hidden="true">🎴</span>
                <div className="text-left">
                  <p className="text-purple-300 font-black text-sm">#55 El Coleccionista</p>
                  <p className="text-[9px] text-purple-400/60 uppercase tracking-wider font-black">
                    Carta Trofeo · Mítica
                  </p>
                </div>
              </div>
            </div>

            <button
              onClick={() => setStep(3)}
              className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white shadow-[0_0_24px_rgba(168,85,247,0.25)] active:scale-95 transition-all"
            >
              Continuar — Datos de envio
            </button>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════
            PASO 3 — Envío
        ══════════════════════════════════════════════════ */}
        {step === 3 && (
          <div className="p-6 flex flex-col gap-4 max-h-[72vh] overflow-y-auto">
            {!submitted ? (
              <>
                {claimId && (
                  <div className="bg-emerald-500/8 border border-emerald-500/20 rounded-xl px-4 py-2.5 flex items-center gap-2">
                    <CheckCircle size={14} className="text-emerald-400 shrink-0" />
                    <p className="text-xs text-emerald-300">
                      Reclamo #{claimId} confirmado. Ingresa tu dirección de envío.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3">
                  {FORM_FIELDS.map(({ key, label, placeholder, type }) => (
                    <div key={key} className="flex flex-col gap-1">
                      <label
                        htmlFor={`ship-${key}`}
                        className="text-[9px] font-black uppercase tracking-wider text-slate-500"
                      >
                        {label}
                      </label>
                      <input
                        id={`ship-${key}`}
                        type={type ?? 'text'}
                        value={form[key]}
                        onChange={e => updateField(key, e.target.value)}
                        placeholder={placeholder}
                        className="bg-slate-900/80 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-xs font-medium focus:outline-none focus:border-purple-500/60 transition-colors placeholder:text-slate-700"
                      />
                    </div>
                  ))}
                </div>

                <p className="text-[9px] text-slate-500 leading-relaxed border-t border-white/5 pt-3">
                  Usamos tu dirección exclusivamente para enviarte tu premio. Tus datos no
                  se comparten con terceros.{' '}
                  <a
                    href="/privacy"
                    className="text-slate-400 underline hover:text-slate-300"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Aviso de privacidad
                  </a>
                  .
                </p>

                {formError && (
                  <p className="text-red-400 text-xs font-bold bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2">
                    {formError}
                  </p>
                )}

                <button
                  onClick={handleSubmitShipping}
                  disabled={submitting}
                  className={`w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider transition-all ${
                    submitting
                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      : 'bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-black shadow-[0_0_20px_rgba(16,185,129,0.18)] active:scale-95'
                  }`}
                >
                  {submitting ? 'Guardando...' : 'Confirmar dirección de envío'}
                </button>
              </>
            ) : (
              /* Success: shipping timeline */
              <div className="flex flex-col items-center gap-6 py-4">
                <span className="text-6xl select-none" aria-hidden="true">📬</span>
                <div className="text-center">
                  <p className="font-black text-white text-xl">¡Todo listo!</p>
                  <p className="text-slate-400 text-sm mt-1">
                    Tu pieza #{claimId} está en camino. Recibirás actualizaciones pronto.
                  </p>
                </div>

                {/* Status timeline */}
                <div className="w-full flex flex-col">
                  {TIMELINE.map(({ label, Icon, active }, idx) => (
                    <div key={label} className="flex items-start gap-3">
                      <div className="flex flex-col items-center">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center border ${
                            active
                              ? 'bg-emerald-500 border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.4)]'
                              : 'bg-slate-800 border-slate-700'
                          }`}
                        >
                          <Icon size={13} className={active ? 'text-white' : 'text-slate-600'} />
                        </div>
                        {idx < TIMELINE.length - 1 && (
                          <div className={`w-0.5 h-5 mt-0.5 ${active ? 'bg-emerald-600/40' : 'bg-slate-800'}`} />
                        )}
                      </div>
                      <p
                        className={`text-sm font-bold pt-1 ${
                          active ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      >
                        {label}
                      </p>
                    </div>
                  ))}
                </div>

                <button
                  onClick={onClose}
                  className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black active:scale-95 transition-all shadow-[0_0_20px_rgba(251,191,36,0.2)]"
                >
                  Cerrar
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
