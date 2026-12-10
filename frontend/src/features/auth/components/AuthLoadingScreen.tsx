import React from "react";
import { Loader2 } from "lucide-react";
import { CursorAmbient } from "@/shared/components/CursorAmbient";

export const AuthLoadingScreen: React.FC<{ message?: string }> = ({
  message = "Verifying secure session...",
}) => (
  <div
    data-testid="auth-loading-screen"
    className="relative isolate flex min-h-[100svh] flex-col items-center justify-center overflow-hidden bg-[#09090B] px-4 text-[#F4F4F5]"
  >
    <CursorAmbient />
    <div className="glass-panel flex flex-col items-center gap-4 rounded-[28px] px-8 py-8 text-center shadow-2xl">
      <div className="flex items-center gap-3">
        <img
          src="/assets/warroom-emblem.png"
          alt="WARROOM AI emblem"
          className="h-9 w-auto object-contain drop-shadow-[0_0_16px_rgba(255,75,75,0.45)]"
        />
        <span className="text-lg font-bold tracking-[0.14em] text-white">WARROOM AI</span>
      </div>
      <div className="apple-glass-pill inline-flex items-center gap-2.5 rounded-full px-4 py-2 text-xs font-medium text-zinc-200">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
        <span>{message}</span>
      </div>
    </div>
  </div>
);
