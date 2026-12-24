"use client";

import React, { useEffect, useState } from "react";
import { MessageCircle, X, Send, Sparkles, CreditCard, Headphones } from "lucide-react";
import { SITE_CONTENT } from "@/content/site";

const WHATSAPP_DIGITS = SITE_CONTENT.contact.phone.replace(/\D/g, "");

interface QuickOption {
  id: string;
  title: string;
  subtitle: string;
  message: string;
  icon: "plans" | "about" | "person";
}

const OPTIONS_EN: QuickOption[] = [
  {
    id: "plans",
    title: "Know about Plans & Pricing",
    subtitle: "Compare packages, guest limits & WhatsApp credits",
    message: "Hi NimantranAI team, I want to know about your plans, pricing, and WhatsApp credits.",
    icon: "plans",
  },
  {
    id: "about",
    title: "Know about NimantranAI",
    subtitle: "Invitations, RSVP tracking, QR passes & demo",
    message: "Hi NimantranAI team, please share details about NimantranAI features and how it works for events.",
    icon: "about",
  },
  {
    id: "person",
    title: "Contact a Support Person",
    subtitle: "Talk directly with our team on WhatsApp",
    message: "Hi NimantranAI team, I would like to connect with a support person.",
    icon: "person",
  },
];

const OPTIONS_HI: QuickOption[] = [
  {
    id: "plans",
    title: "प्लान और कीमत के बारे में जानें",
    subtitle: "पैकेज, गेस्ट लिमिट और WhatsApp क्रेडिट्स देखें",
    message: "नमस्ते NimantranAI टीम, मुझे आपके प्लान, कीमत और WhatsApp क्रेडिट्स के बारे में जानना है।",
    icon: "plans",
  },
  {
    id: "about",
    title: "NimantranAI के बारे में जानें",
    subtitle: "निमंत्रण, RSVP ट्रैकिंग, QR पास और डेमो",
    message: "नमस्ते NimantranAI टीम, कृपया NimantranAI की सुविधाओं और इवेंट के लिए इसके उपयोग की जानकारी दें।",
    icon: "about",
  },
  {
    id: "person",
    title: "सपोर्ट टीम से बात करें",
    subtitle: "WhatsApp पर सीधे हमारे प्रतिनिधि से जुड़ें",
    message: "नमस्ते NimantranAI टीम, मुझे आपकी सपोर्ट टीम से बात करनी है।",
    icon: "person",
  },
];

function buildWhatsAppUrl(text: string): string {
  return `https://wa.me/${WHATSAPP_DIGITS}?text=${encodeURIComponent(text)}`;
}

export function WhatsAppSupportWidget({ hindi = false }: { hindi?: boolean }) {
  const [open, setOpen] = useState(false);
  const [customMessage, setCustomMessage] = useState("");
  const options = hindi ? OPTIONS_HI : OPTIONS_EN;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const handleCustomSend = (e: React.FormEvent) => {
    e.preventDefault();
    const text =
      customMessage.trim() ||
      (hindi
        ? "नमस्ते NimantranAI टीम, मुझे मदद चाहिए।"
        : "Hi NimantranAI team, I would like to know more.");
    window.open(buildWhatsAppUrl(text), "_blank", "noopener,noreferrer");
    setCustomMessage("");
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <div
          role="dialog"
          aria-label="WhatsApp Support"
          className="w-[min(340px,calc(100vw-2.5rem))] rounded-2xl border border-[#C5A059]/45 bg-white shadow-[0_20px_50px_-12px_rgba(66,9,29,0.28)] overflow-hidden"
        >
          <div className="bg-[#42091D] text-white px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4 text-[#25D366]" />
                {hindi ? "NimantranAI WhatsApp सहायता" : "NimantranAI WhatsApp Support"}
              </p>
              <p className="text-[11px] text-[#FBF7EF]/80 mt-0.5">
                {hindi ? "योजना, डेमो या सहायता के लिए चुनें" : "Choose a topic or chat with our team"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close WhatsApp support"
              className="rounded-lg p-1 text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3.5 space-y-2 bg-[#FBF7EF]/60">
            {options.map((opt) => (
              <a
                key={opt.id}
                href={buildWhatsAppUrl(opt.message)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-3 rounded-xl border border-[#e8dfd1] bg-white p-3 hover:border-[#780B2C] hover:bg-[#FBF7EF] transition-colors"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#780B2C]/10 text-[#780B2C]">
                  {opt.icon === "plans" && <CreditCard className="w-4 h-4" />}
                  {opt.icon === "about" && <Sparkles className="w-4 h-4" />}
                  {opt.icon === "person" && <Headphones className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#252126]">{opt.title}</p>
                  <p className="text-[11px] text-[#6a6168] mt-0.5">{opt.subtitle}</p>
                </div>
              </a>
            ))}

            <form onSubmit={handleCustomSend} className="pt-1 flex gap-2">
              <input
                type="text"
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder={hindi ? "अपना सवाल लिखें..." : "Or type your question..."}
                className="flex-1 rounded-xl border border-[#d9cfc1] bg-white px-3 py-2 text-xs text-[#252126] focus:outline-none focus:ring-2 focus:ring-[#780B2C]"
              />
              <button
                type="submit"
                aria-label="Send on WhatsApp"
                className="inline-flex items-center justify-center rounded-xl bg-[#25D366] px-3 py-2 text-white hover:bg-[#1ebe5d] transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Open WhatsApp support"
        className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-[#1ebe5d] transition-transform hover:scale-[1.02]"
      >
        <MessageCircle className="w-5 h-5" />
        <span className="hidden sm:inline">{hindi ? "WhatsApp सहायता" : "WhatsApp Support"}</span>
      </button>
    </div>
  );
}
