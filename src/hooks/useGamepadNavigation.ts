import { useEffect, useRef } from "react";

const FOCUSABLE = '[data-gamepad-focusable="true"]:not(:disabled):not([aria-hidden="true"])';

export default function useGamepadNavigation(onBack: () => void, onSection: (direction: number) => void) {
  const callbacks = useRef({ onBack, onSection });
  callbacks.current = { onBack, onSection };

  useEffect(() => {
    let frame: number | null = null;
    let previousAccept = false;
    let previousBack = false;
    let previousLb = false;
    let previousRb = false;
    let controllerActive = false;
    let lastDirection = "";
    let nextRepeat = 0;

    const setControllerMode = (active: boolean) => {
      if (controllerActive === active) return;
      controllerActive = active;
      document.documentElement.classList.toggle("gamepad-active", active);
    };

    const focusables = () => Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(element => {
      const overlay = document.querySelector<HTMLElement>(".modal-backdrop, .lightbox");
      if (overlay && !overlay.contains(element)) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    const moveFocus = (direction: string) => {
      const elements = focusables();
      if (!elements.length) return;
      const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const active = current && elements.includes(current) ? current : null;
      if (!active) {
        (direction === "left" || direction === "up" ? elements[elements.length - 1] : elements[0]).focus();
        return;
      }
      const source = active.getBoundingClientRect();
      const sx = source.left + source.width / 2;
      const sy = source.top + source.height / 2;
      const candidates = elements.filter(element => element !== active).map(element => {
        const rect = element.getBoundingClientRect();
        const dx = rect.left + rect.width / 2 - sx;
        const dy = rect.top + rect.height / 2 - sy;
        const primary = direction === "left" ? -dx : direction === "right" ? dx : direction === "up" ? -dy : dy;
        const cross = direction === "left" || direction === "right" ? Math.abs(dy) : Math.abs(dx);
        return { element, primary, score: primary > 0 ? primary + cross * 1.65 : Number.POSITIVE_INFINITY };
      }).filter(candidate => Number.isFinite(candidate.score)).sort((a, b) => a.score - b.score);
      const target = candidates[0]?.element;
      if (target) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
      }
    };

    const onMouseMove = () => setControllerMode(false);
    const markFocusable = () => {
      document.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled),[role='button']").forEach(element => {
        element.dataset.gamepadFocusable = "true";
      });
    };
    const triggerBack = () => {
      const event = new Event("gamepad-back", { cancelable: true });
      window.dispatchEvent(event);
      if (!event.defaultPrevented) callbacks.current.onBack();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") triggerBack();
      if (event.key === "Enter" && document.documentElement.classList.contains("gamepad-active")) {
        (document.activeElement as HTMLElement | null)?.click?.();
      }
    };
    const resetButtonState = () => {
      previousAccept = previousBack = previousLb = previousRb = false;
      lastDirection = "";
      nextRepeat = 0;
    };
    const hasConnectedGamepad = () => {
      const pads = navigator.getGamepads?.();
      return !!pads && Array.from(pads).some(pad => pad?.connected);
    };
    const stopPolling = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      resetButtonState();
    };
    const startPolling = () => {
      if (frame === null && hasConnectedGamepad()) frame = requestAnimationFrame(tick);
    };
    const onGamepadConnected = () => startPolling();
    const onGamepadDisconnected = () => {
      if (!hasConnectedGamepad()) {
        stopPolling();
        setControllerMode(false);
      }
    };
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("gamepadconnected", onGamepadConnected);
    window.addEventListener("gamepaddisconnected", onGamepadDisconnected);
    markFocusable();
    const observer = new MutationObserver(markFocusable);
    observer.observe(document.body, { childList: true, subtree: true });

    const tick = (time: number) => {
      const pads = navigator.getGamepads?.();
      const pad = pads ? Array.from(pads).find(item => item?.connected) : null;
      if (pad) {
        const axisX = Math.abs(pad.axes[0] ?? 0) > 0.5 ? pad.axes[0] : 0;
        const axisY = Math.abs(pad.axes[1] ?? 0) > 0.5 ? pad.axes[1] : 0;
        const left = !!pad.buttons[14]?.pressed || axisX < 0;
        const right = !!pad.buttons[15]?.pressed || axisX > 0;
        const up = !!pad.buttons[12]?.pressed || axisY < 0;
        const down = !!pad.buttons[13]?.pressed || axisY > 0;
        const direction = left ? "left" : right ? "right" : up ? "up" : down ? "down" : "";
        if (direction) {
          setControllerMode(true);
          if (direction !== lastDirection || time >= nextRepeat) {
            moveFocus(direction);
            nextRepeat = time + (direction === lastDirection ? 160 : 160);
          }
        } else {
          lastDirection = "";
        }
        if (direction) lastDirection = direction;

        const accept = !!pad.buttons[0]?.pressed;
        if (accept && !previousAccept) {
          setControllerMode(true);
          (document.activeElement as HTMLElement | null)?.click?.();
        }
        previousAccept = accept;
        const back = !!pad.buttons[1]?.pressed;
        if (back && !previousBack) { setControllerMode(true); triggerBack(); }
        previousBack = back;
        const lb = !!pad.buttons[4]?.pressed;
        if (lb && !previousLb && !document.querySelector(".modal-backdrop, .lightbox")) { setControllerMode(true); callbacks.current.onSection(-1); }
        previousLb = lb;
        const rb = !!pad.buttons[5]?.pressed;
        if (rb && !previousRb && !document.querySelector(".modal-backdrop, .lightbox")) { setControllerMode(true); callbacks.current.onSection(1); }
        previousRb = rb;
      } else {
        frame = null;
        resetButtonState();
        setControllerMode(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    startPolling();
    return () => {
      stopPolling();
      observer.disconnect();
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("gamepadconnected", onGamepadConnected);
      window.removeEventListener("gamepaddisconnected", onGamepadDisconnected);
      document.documentElement.classList.remove("gamepad-active");
    };
  }, []);
}
