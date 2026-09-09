"use client";
import React from "react";

export interface WorldCardAction {
  label: string;
  onClick: () => void;
  variant?: "primary" | "secondary";
}

export interface WorldCardProps {
  title: string;
  lines?: string[];
  actions?: WorldCardAction[];
  onClose?: () => void;
  children?: React.ReactNode;
}

/**
 * Tarjeta informativa del mundo (sin hold). Muestra título, líneas y acciones.
 * Se usa para mostrar odds, listados P2P, info del Santuario, etc.
 */
export function WorldCard({
  title,
  lines = [],
  actions = [],
  onClose,
  children,
}: WorldCardProps) {
  return (
    <div
      className="rounded-xl border border-white/20 bg-[#1a102f]/95 backdrop-blur-sm p-4 shadow-2xl"
      style={{ minWidth: 240, maxWidth: 320 }}
      role="dialog"
      aria-modal
      aria-label={title}
    >
      <p className="text-sm font-bold text-white text-center mb-2">{title}</p>

      {lines.map((l, i) => (
        <p key={i} className="text-xs text-white/70 text-center leading-tight mb-1">{l}</p>
      ))}

      {children}

      {actions.map((a, i) => (
        <button
          key={i}
          onClick={a.onClick}
          className={
            `mt-2 w-full text-sm font-medium py-3 rounded-lg min-h-[44px] ` +
            (a.variant === "secondary"
              ? "bg-white/10 text-white/80"
              : "bg-[#E4007C] text-white")
          }
        >
          {a.label}
        </button>
      ))}

      {onClose && (
        <button
          onClick={onClose}
          className="mt-2 w-full text-xs text-white/50 py-3 rounded-lg active:bg-white/5 min-h-[44px]"
          aria-label="Cerrar"
        >
          Cerrar
        </button>
      )}
    </div>
  );
}
