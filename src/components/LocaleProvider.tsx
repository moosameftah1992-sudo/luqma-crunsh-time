"use client";
import React, { createContext, useContext, useState, useEffect } from "react";
import { dictionaries, Locale } from "@/lib/i18n/dictionaries";
import { CurrencyCode } from "@/lib/currency";

interface LocaleContextValue {
  locale: Locale;
  isAr: boolean;
  toggleLocale: () => void;
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  t: (typeof dictionaries)["ar"] | (typeof dictionaries)["en"];
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: "ar",
  isAr: true,
  toggleLocale: () => {},
  currency: "BHD",
  setCurrency: () => {},
  t: dictionaries.ar,
});

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<Locale>("ar");
  const [currency, setCurrency] = useState<CurrencyCode>("BHD");

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  const toggleLocale = () => setLocale((prev) => (prev === "ar" ? "en" : "ar"));

  return (
    <LocaleContext.Provider
      value={{
        locale,
        isAr: locale === "ar",
        toggleLocale,
        currency,
        setCurrency,
        t: dictionaries[locale],
      }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}
