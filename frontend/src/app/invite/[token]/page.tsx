"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";

interface InviteFunction {
  id: string;
  name: string;
  startTime: string;
  venueName?: string;
  googleMapsUrl?: string;
}

interface InviteData {
  guest: { name: string };
  event: {
    name: string;
    category?: string;
    startDate: string;
    venue?: { name?: string; address?: string; city?: string; googleMapsUrl?: string };
    hosts?: Array<{ name?: string }>;
    contactPersons?: Array<{ name: string; phone?: string }>;
    invitationCard?: {
      language?: "en" | "hi" | "bilingual";
      personalizeName?: boolean;
      fieldValues?: {
        hostNames?: string;
        eventTitle?: string;
        dateText?: string;
        timeText?: string;
        venueText?: string;
        mapUrl?: string;
        functionsText?: string;
        customMessage?: string;
        speakerLine?: string;
        dressCode?: string;
        sevadarContact?: string;
      };
    };
    systemTemplate?: {
      name?: string;
      category?: "wedding" | "corporate" | "spiritual";
      theme?: {
        bgColor: string;
        cardColor: string;
        accentColor: string;
        textColor: string;
        borderColor: string;
      };
    };
  };
  functions: InviteFunction[];
}

export default function ShareableInvitationCardPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000").replace(/\/$/, "");

  const [data, setData] = useState<InviteData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    fetch(`${apiBase}/api/v1/guest/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json?.error?.message || "Invitation link is invalid or expired");
        setData(json.data as InviteData);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [apiBase, token]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1f1916]">
        <Loader2 className="w-8 h-8 animate-spin text-[#c59d5f]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1f1916] p-4">
        <div className="max-w-[430px] w-full rounded-2xl bg-[#fcf9f2] p-8 text-center border-2 border-[#c59d5f]">
          <p className="text-sm font-medium text-[#8c6239]">{error || "Invitation not found"}</p>
        </div>
      </div>
    );
  }

  const theme = data.event.systemTemplate?.theme ?? {
    bgColor: "#1f1916",
    cardColor: "#fcf9f2",
    accentColor: "#8c6239",
    textColor: "#3a2e26",
    borderColor: "#c59d5f",
  };
  const cardCategory = data.event.systemTemplate?.category ?? "wedding";
  const fv = data.event.invitationCard?.fieldValues;
  const eventDate = new Date(data.event.startDate);
  const weekday = eventDate.toLocaleDateString("en-IN", { weekday: "long" }).toUpperCase();
  const fullDate =
    fv?.dateText ||
    eventDate.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }).toUpperCase();
  const hostLine = fv?.hostNames || data.event.hosts?.map((h) => h.name).filter(Boolean).join(" & ");
  const venueAddress = fv?.venueText || [data.event.venue?.address, data.event.venue?.city].filter(Boolean).join(", ");
  const mapUrl = fv?.mapUrl || data.event.venue?.googleMapsUrl || "https://maps.google.com";
  const headerBlessing =
    cardCategory === "corporate"
      ? "OFFICIAL EVENT INVITATION"
      : cardCategory === "spiritual"
        ? "|| SACRED INVITATION ||"
        : "|| Shree Ganeshaya Namah ||";

  return (
    <>
      <style jsx global>{`
        @import url("https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Great+Vibes&display=swap");
        @keyframes aamantraFadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .aamantra-fade-in {
          animation: aamantraFadeIn 0.8s ease-out both;
        }
      `}</style>

      <div
        className="min-h-screen flex items-center justify-center p-4"
        style={{ backgroundColor: theme.bgColor, color: theme.textColor, fontFamily: "'Cormorant Garamond', serif" }}
      >
        <div className="aamantra-fade-in w-full max-w-[430px] rounded-2xl p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.5)]" style={{ backgroundColor: theme.cardColor }}>
          <div
            className="rounded-xl border-2 px-6 py-9 text-center"
            style={{ borderColor: theme.borderColor, backgroundColor: theme.cardColor }}
          >
            <div className="text-lg tracking-[6px] mb-3.5" style={{ color: theme.borderColor }}>✦ ❖ ✦</div>

            <div
              className="text-xs tracking-[3px] uppercase mb-4"
              style={{ fontFamily: "'Cinzel', serif", color: theme.accentColor }}
            >
              {headerBlessing}
            </div>

            <p className="text-[1.05rem] leading-relaxed italic mb-4">
              {hostLine ? (
                <>
                  {hostLine}
                  <br />
                  cordially invite <span className="font-semibold not-italic" style={{ color: theme.accentColor }}>{data.guest.name}</span> to
                </>
              ) : (
                <>
                  {cardCategory === "corporate" ? "You are cordially invited to" : "With the blessings of our parents & elders, we joyfully invite"}{" "}
                  <span className="font-semibold not-italic" style={{ color: theme.accentColor }}>{data.guest.name}</span>
                </>
              )}
            </p>

            <h1
              className="text-[2.9rem] leading-[1.15] my-2.5"
              style={{ fontFamily: "'Great Vibes', cursive", color: theme.accentColor }}
            >
              {fv?.eventTitle || data.event.name}
            </h1>

            <div
              className="w-3/5 h-px mx-auto my-5"
              style={{ background: "linear-gradient(to right, transparent, #c59d5f, transparent)" }}
            />

            <div className="my-4" style={{ fontFamily: "'Cinzel', serif" }}>
              <div className="text-sm tracking-[2px] text-[#8c6239]">{weekday}</div>
              <div className="text-2xl font-bold my-1 tracking-wide">{fullDate}</div>
            </div>

            {data.functions.length > 0 && (
              <div className="mt-5 flex flex-col gap-3">
                {data.functions.map((fn) => (
                  <div
                    key={fn.id}
                    className="rounded-lg border border-[#c59d5f]/40 bg-white/75 p-3"
                  >
                    <h3
                      className="text-base text-[#8c6239] tracking-[1.5px] mb-1"
                      style={{ fontFamily: "'Cinzel', serif" }}
                    >
                      {fn.name}
                    </h3>
                    <p className="text-base leading-snug">
                      {new Date(fn.startTime).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                      {fn.venueName ? ` · ${fn.venueName}` : ""}
                    </p>
                    {fn.googleMapsUrl && (
                      <a href={fn.googleMapsUrl} target="_blank" rel="noreferrer" className="text-sm underline text-[#8c6239]">
                        Location
                      </a>
                    )}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`${apiBase}/api/v1/guest/${encodeURIComponent(token)}/functions/${fn.id}/card`}
                      alt={`${fn.name} invitation card`}
                      loading="lazy"
                      className="mt-2 w-full rounded-lg"
                    />
                  </div>
                ))}
              </div>
            )}

            {data.event.venue?.name && (
              <div className="mt-6 text-[1.05rem]">
                <strong
                  className="block text-[#8c6239] text-lg mb-1"
                  style={{ fontFamily: "'Cinzel', serif" }}
                >
                  {data.event.venue.name}
                </strong>
                {venueAddress && <span>{venueAddress}</span>}
                <br />
                <a
                  href={mapUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block mt-3.5 px-6 py-2.5 rounded-full bg-[#8c6239] hover:bg-[#c59d5f] text-white text-xs tracking-[1.5px] transition"
                  style={{ fontFamily: "'Cinzel', serif" }}
                >
                  View Location on Map
                </a>
              </div>
            )}

            {data.event.contactPersons?.some((c) => c.phone) && (
              <div className="mt-6 space-y-1 text-base">
                {data.event.contactPersons
                  .filter((c) => c.phone)
                  .map((c) => (
                    <a key={c.phone} href={`tel:${c.phone!.replace(/[^+\d]/g, "")}`} className="block underline">
                      Call {c.name}: {c.phone}
                    </a>
                  ))}
              </div>
            )}

            <p className="mt-6 text-[0.95rem] italic text-[#8c6239]">
              Your presence and blessings are the only gift we seek.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
