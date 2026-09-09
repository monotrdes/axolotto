"use client";
/**
 * F3 — BottomSheet mínimo con un input y botón OK.
 * Usado para Renombrar tabla, precio de venta, nombre de tabla nueva, etc.
 */
import React, { useRef, useEffect } from "react";
import { X } from "lucide-react";

interface TextSheetProps {
  title: string;
  placeholder?: string;
  initial?: string;
  inputMode?: "text" | "numeric";
  onSubmit: (value: string) => void;
  onClose: () => void;
}

export default function TextSheet({
  title,
  placeholder,
  initial = "",
  inputMode = "text",
  onSubmit,
  onClose,
}: TextSheetProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValueState] = React.useState(initial);

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 80);
  }, []);

  const handleSubmit = () => {
    const v = value.trim();
    if (!v) return;
    onSubmit(v);
    onClose();
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[var(--z-sheet)] animate-slide-up">
      <div className="bg-[#0f0f23] border-t border-white/10 rounded-t-2xl shadow-2xl px-4 py-5 flex flex-col gap-4 max-w-lg mx-auto">
        <div className="flex items-center justify-between">
          <p className="font-black text-white text-sm uppercase tracking-wider">{title}</p>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>
        <input
          ref={inputRef}
          type={inputMode === "numeric" ? "number" : "text"}
          inputMode={inputMode}
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValueState(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
          className="bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-purple-500/60 transition-colors placeholder:text-slate-600 min-h-[44px] w-full"
        />
        <button
          onClick={handleSubmit}
          className="w-full py-3 rounded-xl font-black text-sm uppercase tracking-wider bg-gradient-to-r from-purple-600 to-indigo-500 text-white active:scale-95 transition-all min-h-[44px]"
        >
          OK
        </button>
      </div>
    </div>
  );
}
