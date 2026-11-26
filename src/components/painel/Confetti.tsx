"use client";

import { useEffect, useRef } from "react";

const COLORS = ["#f472b6", "#facc15", "#38bdf8", "#34d399", "#a78bfa", "#fb923c", "#ffffff"];
const FRAME_MS = 1000 / 30; // 30 quadros/s bastam e poupam a CPU do SM-T560

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
  round: boolean;
  sway: number;
}

function spawn(width: number, height: number, initial: boolean): Particle {
  return {
    x: Math.random() * width,
    y: initial ? Math.random() * height - height : -20 - Math.random() * 60,
    vx: (Math.random() - 0.5) * 0.6,
    vy: 1.2 + Math.random() * 1.8,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.15,
    w: 6 + Math.random() * 6,
    h: 10 + Math.random() * 8,
    color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
    round: Math.random() < 0.25,
    sway: Math.random() * Math.PI * 2,
  };
}

/**
 * Confetes em Canvas 2D, leves: quantidade limitada de partículas,
 * reaproveitadas ao sair da tela (sem criar objetos a cada quadro),
 * ~30 quadros/s, pausa quando a página fica oculta e libera tudo ao fechar.
 */
export function Confetti({ count = 70 }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    const resize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    resize();

    const particles: Particle[] = [];
    for (let i = 0; i < count; i++) particles.push(spawn(width, height, true));

    let raf = 0;
    let last = 0;
    let running = true;

    const frame = (t: number) => {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (t - last < FRAME_MS) return;
      const dt = last ? Math.min(3, (t - last) / FRAME_MS) : 1;
      last = t;
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]!;
        p.sway += 0.05 * dt;
        p.x += (p.vx + Math.sin(p.sway) * 0.6) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y > height + 20) particles[i] = spawn(width, height, false);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Simula o "giro" do papel encolhendo a largura.
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w * Math.abs(Math.cos(p.sway)), p.h);
        }
        ctx.restore();
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (!running) {
          running = true;
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      } else {
        running = false;
        cancelAnimationFrame(raf);
      }
    };

    raf = requestAnimationFrame(frame);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      ctx.clearRect(0, 0, width, height);
      canvas.width = canvas.height = 0; // libera a memória do canvas
    };
  }, [count]);

  return <canvas ref={ref} className="pointer-events-none absolute left-0 top-0 h-full w-full" aria-hidden />;
}
