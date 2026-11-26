"use client";
import React, { useState, useEffect } from "react";
import { useLocale } from "@/components/LocaleProvider";

interface LuqmaLogoProps {
  compact?: boolean;
  variant?: "main" | "header";
  customLogoUrl?: string | null;
  customTitleAr?: string;
  customTitleEn?: string;
  customSubtitleAr?: string;
  customSubtitleEn?: string;
}

export function LuqmaLogo({
  compact = false,
  variant = "main",
  customLogoUrl,
  customTitleAr,
  customTitleEn,
  customSubtitleAr,
  customSubtitleEn,
}: LuqmaLogoProps) {
  const { isAr } = useLocale();
  const primaryPng = variant === "header" ? "/header-logo.png" : "/logo.png";
  const fallbackSvg = variant === "header" ? "/header-logo.svg" : "/logo.svg";
  const [src, setSrc] = useState(customLogoUrl || primaryPng);

  useEffect(() => {
    setSrc(customLogoUrl || primaryPng);
  }, [customLogoUrl, primaryPng]);

  const titleText = isAr
    ? customTitleAr || "لقمة - عمليات التشغيل"
    : customTitleEn || "Luqma operation";

  const subtitleText = isAr
    ? customSubtitleAr || "حلول وعمليات المطاعم"
    : customSubtitleEn || "Restaurant Solutions & Operations";

  return (
    <div className="flex items-center gap-3 select-none">
      <img
        src={src}
        alt={titleText}
        width={42}
        height={42}
        onError={() => {
          if (src !== fallbackSvg) setSrc(fallbackSvg);
        }}
        className="w-[42px] h-[42px] rounded-xl object-contain border border-slate-100 bg-white"
      />
      {!compact && (
        <div className="leading-tight">
          <div className="flex items-baseline gap-1.5">
            <span className="text-base font-bold tracking-tight text-[#091E36]">
              {titleText}
            </span>
          </div>
          <p className="text-[11px] font-medium text-slate-500">
            {subtitleText}
          </p>
        </div>
      )}
    </div>
  );
}
