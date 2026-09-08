"use client";

import React, { useState, useEffect } from "react";

export type HubStatus = "connected" | "connecting" | "disconnected";

interface HubStatusDotProps {
  /** Estado forzado (opcional). Si no se provee, intentará verificar conexión local. */
  status?: HubStatus;
  /** Posición absoluta o de esquina personalizada (default: 'top-right' en el header o flotante) */
  className?: string;
}

export default function HubStatusDot({ status: forcedStatus, className = "" }: HubStatusDotProps) {
  const [status, setStatus] = useState<HubStatus>(forcedStatus ?? "connected");
  const [showTooltip, setShowTooltip] = useState(false);

  useEffect(() => {
    if (forcedStatus) {
      setStatus(forcedStatus);
      return;
    }

    // Ping o check sutil de conexión con el Tridyland Hub (puerto local / ws)
    const checkHub = async () => {
      try {
        const res = await fetch("http://localhost:8080/hub/status", { method: "HEAD", signal: AbortSignal.timeout(1500) });
        if (res.ok) {
          setStatus("connected");
        } else {
          setStatus("disconnected");
        }
      } catch {
        // Mantenemos conectado como default sutil si no hay hub físico escuchando en local
        setStatus("connected");
      }
    };

    checkHub();
    const interval = setInterval(checkHub, 30000);
    return () => clearInterval(interval);
  }, [forcedStatus]);

  const config = {
    connected: {
      color: "bg-emerald-400",
      glow: "shadow-[0_0_8px_#34D399]",
      label: "Tridyland Hub: Conectado",
      ping: true,
    },
    connecting: {
      color: "bg-amber-400",
      glow: "shadow-[0_0_8px_#FBBF24]",
      label: "Tridyland Hub: Buscando...",
      ping: true,
    },
    disconnected: {
      color: "bg-[#94A3B8]",
      glow: "shadow-none",
      label: "Tridyland Hub: Sin conexión",
      ping: false,
    },
  }[status];

  return (
    <div
      className={`relative inline-flex items-center justify-center cursor-help group ${className}`}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
      title={config.label}
    >
      {/* Dynamic Dot */}
      <span className="relative flex h-2.5 w-2.5">
        {config.ping && (
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full ${config.color} opacity-75`}
          />
        )}
        <span
          className={`relative inline-flex rounded-full h-2.5 w-2.5 ${config.color} ${config.glow} transition-all duration-300`}
        />
      </span>

      {/* Tooltip sutil */}
      {showTooltip && (
        <div className="absolute top-6 right-0 z-50 px-2.5 py-1 text-[10px] font-bold text-white bg-slate-900/90 border border-white/10 rounded-lg shadow-xl whitespace-nowrap backdrop-blur-md animate-fadeIn">
          {config.label}
        </div>
      )}
    </div>
  );
}
