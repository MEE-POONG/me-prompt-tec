"use client";

import { useEffect, useRef, useState } from "react";
import { Smartphone } from "lucide-react";
import Tilt from "react-parallax-tilt";
import { clamp, projectTilt } from "../lib/motion.mjs";
import { labels } from "../lib/i18n.mjs";

export function useMotionPreferences() {
  const [settings, setSettings] = useState({ reduced: true, pointer: false });
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const pointer = matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setSettings({ reduced: motion.matches, pointer: pointer.matches });
    update();
    motion.addEventListener("change", update);
    pointer.addEventListener("change", update);
    return () => {
      motion.removeEventListener("change", update);
      pointer.removeEventListener("change", update);
    };
  }, []);
  return settings;
}

export function CircuitBackdrop() {
  const layer = useRef(null);
  const { reduced, pointer } = useMotionPreferences();

  useEffect(() => {
    if (reduced || !pointer) return;
    const element = layer.current;
    let frame = 0;
    let x = 0;
    let y = 0;

    function paint() {
      frame = 0;
      element.style.setProperty("--trace-x", `${x}px`);
      element.style.setProperty("--trace-y", `${y}px`);
      element.dataset.lit = "";
    }
    function clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      delete element.dataset.lit;
    }
    function follow(event) {
      if (event.pointerType !== "mouse") { clear(); return; }
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(paint);
    }

    const controller = new AbortController();
    const options = { passive: true, signal: controller.signal };
    window.addEventListener("pointermove", follow, options);
    document.documentElement.addEventListener("pointerleave", clear, options);
    window.addEventListener("blur", clear, options);
    return () => { controller.abort(); clear(); };
  }, [reduced, pointer]);

  return <div className="circuit-backdrop" ref={layer} aria-hidden="true" />;
}

function shiftShadow(element, x, y, distance) {
  element.style.setProperty("--shadow-x", `${Math.round(-clamp(x, 1) * distance)}px`);
  element.style.setProperty("--shadow-y", `${Math.round(-clamp(y, 1) * distance * 0.62)}px`);
}

function usePointerShadow(enabled, distance) {
  const ref = useRef(null);
  const animation = useRef(0);
  function clear() {
    cancelAnimationFrame(animation.current);
    if (ref.current) shiftShadow(ref.current, 0, 0, distance);
  }

  useEffect(() => {
    const element = ref.current;
    return () => {
      cancelAnimationFrame(animation.current);
      element?.style.removeProperty("--shadow-x");
      element?.style.removeProperty("--shadow-y");
    };
  }, [enabled]);

  function follow({ clientX, clientY, pointerType }) {
    if (!enabled || !ref.current || pointerType === "touch") return;
    cancelAnimationFrame(animation.current);
    animation.current = requestAnimationFrame(() => {
      const element = ref.current;
      if (!element) return;
      const { left, top, width, height } = element.getBoundingClientRect();
      if (width < 1 || height < 1) return;
      shiftShadow(element, 2 * (clientX - left) / width - 1, 2 * (clientY - top) / height - 1, distance);
    });
  }

  return { ref, onPointerMove: follow, onPointerLeave: enabled ? clear : undefined, onPointerCancel: enabled ? clear : undefined };
}

export function CardShadow({ children, tilt = false }) {
  const { reduced, pointer } = useMotionPreferences();
  const interactive = !reduced && pointer;
  const shadow = usePointerShadow(interactive, 14);
  return <div className="card-cast" {...shadow}>
    {tilt ? <Tilt className="person-tilt" tiltEnable={interactive} tiltMaxAngleX={5} tiltMaxAngleY={5}
      transitionSpeed={350} perspective={1150}>{children}</Tilt> : children}
  </div>;
}

export function Reveal({ children, className }) {
  const root = useRef(null);
  const { reduced } = useMotionPreferences();
  useEffect(() => {
    if (reduced || !root.current || !("IntersectionObserver" in window)) return;
    const element = root.current;
    let animation;
    let disposed = false;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const library = await import("animejs").catch(() => null);
      if (!library) return;
      const { animate, stagger } = library;
      if (disposed) return;
      animation = animate(element.querySelectorAll("[data-enter]"), {
        opacity: [0.38, 1], y: [16, 0], duration: 580, delay: stagger(85), ease: "outExpo",
      });
    }, { threshold: 0.12 });
    observer.observe(element);
    return () => { disposed = true; observer.disconnect(); animation?.revert(); };
  }, [reduced]);
  return <div ref={root} className={className}>{children}</div>;
}

export function HeroArt({ locale = "th" }) {
  const t = labels[locale];
  const { reduced, pointer } = useMotionPreferences();
  const art = useRef(null);
  const [supported, setSupported] = useState(false);
  const [sensor, setSensor] = useState(false);
  const [message, setMessage] = useState("");
  const shadow = usePointerShadow(!reduced && pointer && !sensor, 34);
  const stage = shadow.ref;
  useEffect(() => {
    setSupported(window.isSecureContext && "DeviceOrientationEvent" in window && navigator.maxTouchPoints > 0);
  }, []);

  useEffect(() => {
    const element = art.current;
    const shadowStage = stage.current;
    if (!sensor || reduced || !element || !shadowStage) return;
    let base;
    let frame;
    const delta = (value, startingValue) => (value - startingValue + 540) % 360 - 180;
    const orient = (event) => {
      const { beta, gamma } = event;
      if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return;
      base ??= { beta, gamma };
      const angle = screen.orientation?.angle ?? window.orientation ?? 0;
      const { x, y } = projectTilt(delta(beta, base.beta), delta(gamma, base.gamma), angle);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        element.style.setProperty("--angle-x", `${-y}deg`);
        element.style.setProperty("--angle-y", `${x}deg`);
        shiftShadow(shadowStage, x / 8, y / 8, 34);
      });
    };
    const recalibrate = () => {
      base = undefined;
      cancelAnimationFrame(frame);
      element.style.removeProperty("--angle-x");
      element.style.removeProperty("--angle-y");
      shiftShadow(shadowStage, 0, 0, 34);
    };
    window.addEventListener("deviceorientation", orient, { passive: true });
    screen.orientation?.addEventListener("change", recalibrate);
    window.addEventListener("orientationchange", recalibrate);
    return () => {
      window.removeEventListener("deviceorientation", orient);
      screen.orientation?.removeEventListener("change", recalibrate);
      window.removeEventListener("orientationchange", recalibrate);
      recalibrate();
    };
  }, [sensor, reduced, stage]);

  async function toggleTilt() {
    setMessage("");
    if (sensor) { setSensor(false); return; }
    try {
      const permission = window.DeviceOrientationEvent.requestPermission;
      if (permission && await permission.call(window.DeviceOrientationEvent) !== "granted") {
        setMessage(t.deniedTilt);
        return;
      }
      setSensor(true);
    } catch {
      setMessage(t.unsupportedTilt);
    }
  }

  return <div className="hero-media" data-enter>
    <div className="hero-stage" {...shadow}>
      <div className="hero-shadow" aria-hidden="true" />
      <Tilt tiltEnable={!reduced && pointer && !sensor} tiltMaxAngleX={7} tiltMaxAngleY={7} perspective={1050} transitionSpeed={430}>
        <div className="hero-art" ref={art} aria-hidden="true" />
      </Tilt>
    </div>
    {!reduced && supported && <div className="hero-controls">
      <button type="button" aria-pressed={sensor} onClick={toggleTilt}>
        <Smartphone size={15} aria-hidden /> {sensor ? t.disableTilt : t.enableTilt}
      </button>
    </div>}
    {message && <p className="sensor-note" role="status">{message}</p>}
  </div>;
}
