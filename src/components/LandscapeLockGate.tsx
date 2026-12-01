import React, { useState } from 'react';
import { Smartphone, RotateCw } from 'lucide-react';

interface LandscapeLockGateProps {
  active: boolean;
  isAdminOpen: boolean;
}

export const LandscapeLockGate: React.FC<LandscapeLockGateProps> = ({ active, isAdminOpen }) => {
  if (!active || isAdminOpen) return null;

  return (
    <div
      data-testid="landscape-lock-gate"
      className="fixed inset-0 z-[100] bg-slate-950/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center select-none animate-fade-in"
    >
      <div className="w-20 h-20 rounded-3xl bg-amber-400/20 border-2 border-amber-400 flex items-center justify-center animate-bounce mb-6 shadow-[0_0_30px_rgba(245,158,11,0.3)]">
        <Smartphone className="w-10 h-10 text-amber-400 animate-pulse" />
      </div>

      <div className="flex items-center gap-2 mb-2">
        <RotateCw className="w-5 h-5 text-amber-300 animate-spin" />
        <h2 className="font-manga text-2xl sm:text-3xl tracking-wider text-white">
          ROTATE TO LANDSCAPE
        </h2>
      </div>

      <p className="text-xs sm:text-sm text-slate-300 max-w-sm mx-auto leading-relaxed">
        KOOPAL CLASH is designed exclusively for immersive landscape play. Please turn your phone or tablet sideways to continue!
      </p>

      <div className="mt-6 px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-[11px] font-mono-num text-amber-400">
        Landscape Orientation Required
      </div>
    </div>
  );
};
