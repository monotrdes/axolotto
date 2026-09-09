"use client";
/**
 * F3 — Formulario de envío extraído de BurnCeremony (paso 3).
 * Se monta dentro de un BottomSheet desde SheetHost al recibir
 * sheet = { kind: 'burn-shipping', claimId }.
 */
import React, { useState, useCallback } from "react";
import axios from "axios";
import { CheckCircle, Clock, Truck, Package } from "lucide-react";
import { API_BASE } from "@/lib/api";

interface ShippingFormData {
  nombre: string;
  calle: string;
  colonia: string;
  cp: string;
  ciudad: string;
  estado: string;
  telefono: string;
}

const EMPTY: ShippingFormData = {
  nombre: "", calle: "", colonia: "", cp: "", ciudad: "", estado: "", telefono: "",
};

const FIELDS: { key: keyof ShippingFormData; label: string; placeholder: string; type?: string }[] = [
  { key: "nombre",   label: "Nombre completo",  placeholder: "Juan García López" },
  { key: "calle",    label: "Calle y número",    placeholder: "Av. Insurgentes 1234" },
  { key: "colonia",  label: "Colonia",            placeholder: "Roma Norte" },
  { key: "cp",       label: "Código postal",      placeholder: "06600" },
  { key: "ciudad",   label: "Ciudad",             placeholder: "Ciudad de México" },
  { key: "estado",   label: "Estado",             placeholder: "CDMX" },
  { key: "telefono", label: "Teléfono",           placeholder: "+52 55 0000 0000", type: "tel" },
];

const TIMELINE = [
  { label: "Confirmado",  Icon: CheckCircle, active: true  },
  { label: "Imprimiendo", Icon: Clock,       active: false },
  { label: "Enviado",     Icon: Truck,       active: false },
  { label: "Entregado",   Icon: Package,     active: false },
] as const;

interface ShippingFormProps {
  claimId: number;
  token: string;
  onDone: () => void;
}

export default function ShippingForm({ claimId, token, onDone }: ShippingFormProps) {
  const [form, setForm] = useState<ShippingFormData>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = useCallback((key: keyof ShippingFormData, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
  }, []);

  const handleSubmit = async () => {
    const missing = FIELDS.filter((f) => !form[f.key].trim());
    if (missing.length > 0) {
      setError(`Completa: ${missing.map((f) => f.label).join(", ")}`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await axios.post(
        `${API_BASE}/collection/claim/${claimId}/shipping`,
        form,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setSubmitted(true);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(msg ?? "Error al guardar la dirección");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="flex flex-col items-center gap-6 py-6">
        <span className="text-6xl select-none" aria-hidden>📬</span>
        <div className="text-center">
          <p className="font-black text-white text-xl">¡Todo listo!</p>
          <p className="text-slate-400 text-sm mt-1">
            Tu pieza #{claimId} está en camino. Recibirás actualizaciones pronto.
          </p>
        </div>
        <div className="w-full flex flex-col gap-2">
          {TIMELINE.map(({ label, Icon, active }) => (
            <div key={label} className="flex items-center gap-3">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center border ${
                active
                  ? "bg-emerald-500 border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.4)]"
                  : "bg-slate-800 border-slate-700"
              }`}>
                <Icon size={14} className={active ? "text-white" : "text-slate-600"} />
              </div>
              <span className={`text-sm ${active ? "text-white font-bold" : "text-slate-600"}`}>
                {label}
              </span>
            </div>
          ))}
        </div>
        <button
          onClick={onDone}
          className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider bg-gradient-to-r from-emerald-600 to-teal-500 text-black active:scale-95 transition-all min-h-[44px]"
        >
          Listo
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {claimId && (
        <div className="bg-emerald-500/8 border border-emerald-500/20 rounded-xl px-4 py-2.5 flex items-center gap-2">
          <CheckCircle size={14} className="text-emerald-400 shrink-0" />
          <p className="text-xs text-emerald-300">
            Reclamo #{claimId} confirmado. Ingresa tu dirección de envío.
          </p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3">
        {FIELDS.map(({ key, label, placeholder, type }) => (
          <div key={key} className="flex flex-col gap-1">
            <label
              htmlFor={`ship-${key}`}
              className="text-[9px] font-black uppercase tracking-wider text-slate-500"
            >
              {label}
            </label>
            <input
              id={`ship-${key}`}
              type={type ?? "text"}
              value={form[key]}
              onChange={(e) => update(key, e.target.value)}
              placeholder={placeholder}
              className="bg-slate-900/80 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-xs font-medium focus:outline-none focus:border-purple-500/60 transition-colors placeholder:text-slate-700 min-h-[44px]"
            />
          </div>
        ))}
      </div>
      {error && (
        <p className="text-red-400 text-xs font-bold bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2">
          {error}
        </p>
      )}
      <button
        onClick={handleSubmit}
        disabled={submitting}
        className={`w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider transition-all min-h-[44px] ${
          submitting
            ? "bg-slate-800 text-slate-500 cursor-not-allowed"
            : "bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-black shadow-[0_0_20px_rgba(16,185,129,0.18)] active:scale-95"
        }`}
      >
        {submitting ? "Guardando..." : "Confirmar dirección de envío"}
      </button>
      <p className="text-[9px] text-slate-500 leading-relaxed border-t border-white/5 pt-3">
        Usamos tu dirección exclusivamente para enviarte tu premio. Tus datos no se comparten con terceros.
      </p>
    </div>
  );
}
