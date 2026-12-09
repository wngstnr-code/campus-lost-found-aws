"use client";

import { useEffect, useState } from "react";
import { getInstance } from "@/lib/api";

export default function InstanceFooter() {
  const [label, setLabel] = useState("-");

  useEffect(() => {
    let ctrl: AbortController | null = null;
    const tick = async () => {
      ctrl?.abort();
      ctrl = new AbortController();
      try {
        const info = await getInstance(ctrl.signal);
        setLabel(`${info.instanceId} (${info.az})`);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setLabel("-");
      }
    };
    tick();
    const timer = setInterval(tick, 5000);
    return () => {
      clearInterval(timer);
      ctrl?.abort();
    };
  }, []);

  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-5xl px-4 py-4 text-center text-sm text-slate-600">
        Dilayani oleh <span className="font-mono text-slate-800">{label}</span>
      </div>
    </footer>
  );
}
