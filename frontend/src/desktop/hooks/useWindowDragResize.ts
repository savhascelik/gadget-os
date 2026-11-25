import { useRef } from 'react';
import type React from 'react';
import type { WindowLayoutState } from '../../api/backendClient';

export function useWindowDragResize(params: {
  gadgetId: string;
  windowState: WindowLayoutState;
  onFocus: (id: string) => void;
  onUpdateWindow: (id: string, patch: Partial<WindowLayoutState>) => void;
}) {
  const { gadgetId, windowState, onFocus, onUpdateWindow } = params;

  const dragOriginRef = useRef<{
    startX: number;
    startY: number;
    winX: number;
    winY: number;
  } | null>(null);

  const resizeOriginRef = useRef<{
    startX: number;
    startY: number;
    winW: number;
    winH: number;
  } | null>(null);

  const handleTitleBarPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button, [data-no-drag="true"]')) return;
    onFocus(gadgetId);
    if (windowState.isMaximized) return;
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;

    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      winX: windowState.x,
      winY: windowState.y,
    };

    const handleMove = (moveEv: PointerEvent) => {
      if (!dragOriginRef.current) return;
      if (!Number.isFinite(moveEv.clientX) || !Number.isFinite(moveEv.clientY)) return;
      const nextX = Math.max(
        12,
        Math.min(
          Math.max(400, window.innerWidth - 180),
          dragOriginRef.current.winX + (moveEv.clientX - dragOriginRef.current.startX)
        )
      );
      const nextY = Math.max(
        42,
        Math.min(
          Math.max(300, window.innerHeight - 120),
          dragOriginRef.current.winY + (moveEv.clientY - dragOriginRef.current.startY)
        )
      );
      onUpdateWindow(gadgetId, { x: nextX, y: nextY });
    };

    const handleUp = () => {
      dragOriginRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    onFocus(gadgetId);
    if (windowState.isMaximized) return;

    resizeOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      winW: windowState.width,
      winH: windowState.height,
    };

    const handleMove = (moveEv: PointerEvent) => {
      if (!resizeOriginRef.current) return;
      const nextW = Math.max(
        420,
        Math.min(
          1280,
          resizeOriginRef.current.winW + (moveEv.clientX - resizeOriginRef.current.startX)
        )
      );
      const nextH = Math.max(
        320,
        Math.min(
          920,
          resizeOriginRef.current.winH + (moveEv.clientY - resizeOriginRef.current.startY)
        )
      );
      onUpdateWindow(gadgetId, { width: nextW, height: nextH });
    };

    const handleUp = () => {
      resizeOriginRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  return {
    handleTitleBarPointerDown,
    handleResizePointerDown,
  };
}
