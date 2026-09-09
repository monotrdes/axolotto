"use client";

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  accent?: string;
}

export default function BottomSheet({ open, onClose, children, title, accent }: BottomSheetProps) {
  const firstFocusRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<Element | null>(null);

  useEffect(() => {
    if (open) {
      triggerRef.current = document.activeElement;
      // Defer so the panel has rendered before focusing
      requestAnimationFrame(() => {
        firstFocusRef.current?.focus();
      });
    } else if (triggerRef.current instanceof HTMLElement) {
      triggerRef.current.focus();
      triggerRef.current = null;
    }
  }, [open]);

  if (!open) return null;

  const content = (
    <div className="fixed inset-0 z-[var(--z-sheet)]">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-sm pointer-events-auto"
        onClick={onClose}
      />
      {/* Panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title ?? "Panel"}
        className="fixed bottom-0 left-0 right-0 w-full max-w-lg mx-auto animate-sheet-up max-h-[85dvh] flex flex-col bg-[#0D0D1F] rounded-t-[2rem] pb-[env(safe-area-inset-bottom)]"
        style={accent ? { borderTop: `2px solid ${accent}` } : undefined}
      >
        {/* Handle bar / close — ≥44 px touch target */}
        <button
          ref={firstFocusRef}
          onClick={onClose}
          aria-label="Cerrar panel"
          className="w-full flex justify-center items-center min-h-[44px] shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 rounded-t-[2rem]"
        >
          <div className="w-10 h-1 bg-white/20 rounded-full mt-3" />
        </button>
        {/* Optional title */}
        {title && (
          <div className="px-6 pt-4 pb-0 text-sm font-black uppercase tracking-widest text-slate-400 shrink-0">
            {title}
          </div>
        )}
        {/* Scrollable body */}
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-hide">
          {children}
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
