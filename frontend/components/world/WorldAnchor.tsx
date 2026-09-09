"use client";
import React, {
  useEffect,
  useRef,
  type ReactNode,
  type CSSProperties,
} from "react";
import * as THREE from "three";
import { useEngine } from "./EngineContext";

interface WorldAnchorProps {
  /** Objeto 3D cuya posición en pantalla se sigue, o Vector3 estático. */
  target: THREE.Object3D | THREE.Vector3;
  /** Desplazamiento vertical en unidades de mundo antes de proyectar (default 0.6). */
  offsetY?: number;
  /** Si true, escala el elemento con el nivel de zoom de la cámara (default false). */
  scaleWithZoom?: boolean;
  children: ReactNode;
}

const _wp = new THREE.Vector3();
const _ndc = new THREE.Vector3();

/**
 * Ancla un nodo DOM a una posición del mundo 3D.
 * Se suscribe a engine.onAfterRender y proyecta la posición con la cámara
 * ortográfica del motor. Sin framer-motion ni deps nuevas.
 *
 * Renderiza un div `position:fixed` dentro de la capa #world-anchors
 * (fixed inset-0 pointer-events-none z-[var(--z-hud)]; hijos → pointer-events-auto).
 */
export function WorldAnchor({
  target,
  offsetY = 0.6,
  scaleWithZoom = false,
  children,
}: WorldAnchorProps) {
  const engine = useEngine();
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!engine || !wrapRef.current) return;

    const el = wrapRef.current;

    function update() {
      if (!el) return;

      // Obtener posición de mundo
      if (target instanceof THREE.Vector3) {
        _wp.copy(target);
      } else {
        target.getWorldPosition(_wp);
      }
      _wp.y += offsetY;

      // Proyectar con la cámara del motor
      _ndc.copy(_wp).project(engine!.camera);

      const x = (_ndc.x * 0.5 + 0.5) * window.innerWidth;
      const y = (1 - (_ndc.y * 0.5 + 0.5)) * window.innerHeight;

      // Clamp dentro de la zona segura (HUD 56px arriba, Dock 72px abajo, 8px laterales)
      const safeTop = 8 + 56; // 8 margen + 56 HudTop
      const safeBottom = window.innerHeight - 72 - 8; // dock 72 + margen
      const safeLeft = 8;
      const safeRight = window.innerWidth - 8;
      const cx = Math.min(Math.max(x, safeLeft), safeRight);
      const cy = Math.min(Math.max(y, safeTop), safeBottom);

      // Ocultar si fuera de pantalla original (antes del clamp)
      const visible = _ndc.z > -1 && _ndc.z < 1 && x >= -50 && x <= window.innerWidth + 50;
      el.style.visibility = visible ? "visible" : "hidden";

      // Escala con zoom — deshabilitada bajo prefers-reduced-motion
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      let k = 1;
      if (scaleWithZoom && !reducedMotion) {
        const zoom = (engine as unknown as { zoom?: number }).zoom ?? 1;
        k = Math.min(1.25, Math.max(0.85, 1 / zoom));
      }

      el.style.transform = `translate(-50%, -100%) translate(${cx}px, ${cy}px) scale(${k})`;
    }

    engine.onAfterRender.add(update);
    // Ejecutar una vez inmediatamente por si ya hay un frame renderizado
    update();

    return () => {
      engine.onAfterRender.delete(update);
    };
  }, [engine, target, offsetY, scaleWithZoom]);

  const style: CSSProperties = {
    position: "fixed",
    top: 0,
    left: 0,
    willChange: "transform",
    pointerEvents: "auto",
  };

  return (
    <div ref={wrapRef} style={style}>
      {children}
    </div>
  );
}
