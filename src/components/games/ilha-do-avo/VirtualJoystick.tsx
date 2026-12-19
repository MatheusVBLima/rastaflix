"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";

interface VirtualJoystickProps {
  onMove: (dx: number, dz: number) => void;
  disabled?: boolean;
}

const MAX_RADIUS = 44;
const RING_RADIUS = 52;
const DEAD_ZONE = 6;

/**
 * Joystick virtual flutuante para telas touch/mobile.
 * Aceita toque em toda a zona inferior esquerda, centraliza no dedo inicial,
 * atualiza o knob direto via ref (0 re-renders durante o arraste) e garante
 * reset no unmount/disabled/pointercancel para nunca travar o personagem andando.
 */
export const VirtualJoystick = memo(function VirtualJoystick({ onMove, disabled }: VirtualJoystickProps) {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const resetKnobVisual = useCallback(() => {
    if (ringRef.current) {
      ringRef.current.style.left = "";
      ringRef.current.style.top = "";
      ringRef.current.style.transform = "";
    }
    if (knobRef.current) {
      knobRef.current.style.transform = "translate3d(0px, 0px, 0) scale(1)";
    }
  }, []);

  const reset = useCallback(() => {
    const hadPointer = pointerIdRef.current !== null;
    pointerIdRef.current = null;
    resetKnobVisual();
    setActive(false);
    if (hadPointer) onMove(0, 0);
  }, [onMove, resetKnobVisual]);

  useEffect(() => {
    if (disabled && pointerIdRef.current !== null) {
      reset();
    }
  }, [disabled, reset]);

  useEffect(() => {
    return () => {
      if (pointerIdRef.current !== null) {
        pointerIdRef.current = null;
        onMove(0, 0);
      }
    };
  }, [onMove]);

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const dx = clientX - originRef.current.x;
      const dy = clientY - originRef.current.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, MAX_RADIUS);
      const angle = Math.atan2(dy, dx);
      const kx = dist > 0 ? Math.cos(angle) * clamped : 0;
      const ky = dist > 0 ? Math.sin(angle) * clamped : 0;

      if (knobRef.current) {
        knobRef.current.style.transform = `translate3d(${kx}px, ${ky}px, 0) scale(1.06)`;
      }

      if (dist < DEAD_ZONE) {
        onMove(0, 0);
      } else {
        onMove(kx / MAX_RADIUS, ky / MAX_RADIUS);
      }
    },
    [onMove]
  );

  if (disabled) return null;

  return (
    <div
      ref={zoneRef}
      role="application"
      aria-label="Controle direcional"
      style={{ touchAction: "none", WebkitTouchCallout: "none" }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (pointerIdRef.current !== null) return;
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* navegador sem suporte a pointer capture */
        }
        pointerIdRef.current = e.pointerId;

        const rect = e.currentTarget.getBoundingClientRect();
        const localX = Math.max(RING_RADIUS, Math.min(rect.width - RING_RADIUS, e.clientX - rect.left));
        const localY = Math.max(RING_RADIUS, Math.min(rect.height - RING_RADIUS, e.clientY - rect.top));
        originRef.current = { x: rect.left + localX, y: rect.top + localY };

        if (ringRef.current) {
          ringRef.current.style.left = `${localX}px`;
          ringRef.current.style.top = `${localY}px`;
          ringRef.current.style.transform = "translate(-50%, -50%)";
        }
        setActive(true);
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        reset();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        reset();
      }}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) reset();
      }}
      className="relative h-44 w-48 max-w-[46cqw] select-none md:hidden [@media(any-pointer:coarse)]:block!"
    >
      <div
        ref={ringRef}
        className={
          active
            ? "pointer-events-none absolute flex size-[104px] items-center justify-center rounded-full border-2 border-white/40 bg-black/45"
            : "pointer-events-none absolute bottom-4 left-4 flex size-24 items-center justify-center rounded-full border-2 border-white/25 bg-black/35 opacity-80"
        }
      >
        <div className="pointer-events-none size-12 rounded-full border border-white/15" />
        <div
          ref={knobRef}
          className={
            active
              ? "pointer-events-none absolute size-12 rounded-full border-2 border-yellow-300/95 bg-yellow-400/85 shadow-lg transition-none"
              : "pointer-events-none absolute size-11 rounded-full border-2 border-yellow-300/85 bg-yellow-400/75 shadow-lg transition-transform duration-100"
          }
          style={{ transform: "translate3d(0px, 0px, 0) scale(1)" }}
        />
      </div>
    </div>
  );
});
