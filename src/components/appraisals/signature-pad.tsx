"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const W = 640;
const H = 200;
const INK = "#14213d";

/**
 * Draw a signature with a finger, pen or mouse, or type your name (for anyone who cannot draw). Gives a small PNG
 * with a clear background, or null while it is empty. Used on the appraisal page and on the phone page.
 */
export function SignaturePad({ onChange, name }: { onChange: (png: string | null) => void; name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const drawn = useRef(0);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");

  const ctx = () => canvas.current?.getContext("2d") ?? null;
  const give = (has: boolean) => onChange(has ? canvas.current!.toDataURL("image/png") : null);
  const clear = () => {
    ctx()?.clearRect(0, 0, W, H);
    drawn.current = 0;
    onChange(null);
  };

  useEffect(() => {
    const c = ctx();
    if (!typing || !c) return;
    c.clearRect(0, 0, W, H);
    const text = typed.trim();
    if (text) {
      let size = 76;
      do c.font = `italic ${size}px "Snell Roundhand", "Segoe Script", "Brush Script MT", cursive`;
      while (c.measureText(text).width > W - 48 && (size -= 4) > 20);
      c.fillStyle = INK;
      c.textBaseline = "middle";
      c.fillText(text, 24, H / 2);
    }
    give(text.length > 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed, typing]);

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const down = (e: React.PointerEvent) => {
    if (typing) return;
    e.preventDefault();
    canvas.current!.setPointerCapture(e.pointerId);
    last.current = at(e);
  };
  const move = (e: React.PointerEvent) => {
    const c = ctx();
    if (!last.current || !c) return;
    const to = at(e);
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.lineCap = c.lineJoin = "round";
    c.beginPath();
    c.moveTo(last.current.x, last.current.y);
    c.lineTo(to.x, to.y);
    c.stroke();
    drawn.current += Math.hypot(to.x - last.current.x, to.y - last.current.y);
    last.current = to;
  };
  const up = () => {
    if (!last.current) return;
    last.current = null;
    // A stray tap is not a signature.
    give(drawn.current > 60);
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <canvas
          ref={canvas} width={W} height={H} role="img" aria-label={typing ? "Your typed signature" : "Draw your signature here"}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="light w-full touch-none rounded-lg border-2 border-dashed border-gray-600 bg-on-color"
          style={{ aspectRatio: `${W} / ${H}`, cursor: typing ? "default" : "crosshair" }}
        />
      </div>
      {typing && <Input autoFocus aria-label="Type your full name" placeholder={name} maxLength={80} value={typed} onChange={(e) => setTyped(e.target.value)} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => { clear(); setTyped(""); }}>Clear</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => { clear(); setTyped(""); setTyping((t) => !t); }}>{typing ? "Draw it instead" : "Type my name instead"}</Button>
      </div>
    </div>
  );
}
