"use client";

import React, { useState } from "react";
import { SITE_CONTENT } from "@/content/site";

export default function ContactPage() {
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000").replace(/\/$/, "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [eventType, setEventType] = useState("Wedding");
  const [guestCount, setGuestCount] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!name.trim() || !phone.trim() || !email.trim() || !message.trim()) {
      setError("Please fill in all required fields.");
      return;
    }
    if (!consent) {
      setError("Please accept the consent checkbox before submitting.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${apiBase}/api/v1/public/contact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          eventType,
          guestCount: guestCount.trim() || undefined,
          message: message.trim(),
          consent,
          website,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Could not submit your inquiry.");
      }
      setSuccess(json.message || "Thank you! Our team will reach out shortly.");
      setName("");
      setPhone("");
      setEmail("");
      setGuestCount("");
      setMessage("");
      setConsent(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <div className="text-center space-y-2 mb-10">
        <h1 className="font-[family-name:var(--font-cinzel)] text-3xl sm:text-4xl font-bold text-[#8c6239]">
          Contact Us
        </h1>
        <p className="text-lg text-[#3a2e26]/85">Share your event details and our team will connect with you.</p>
      </div>

      <div className="grid gap-8 md:grid-cols-3">
        <div className="rounded-2xl border border-[#c59d5f]/40 bg-white/85 p-6 space-y-4 h-fit">
          <h2 className="font-[family-name:var(--font-cinzel)] text-base font-bold text-[#8c6239]">Reach Us</h2>
          <div className="space-y-2 text-sm text-[#3a2e26]/85">
            <p>{SITE_CONTENT.contact.email}</p>
            <p>{SITE_CONTENT.contact.phone}</p>
            <p>{SITE_CONTENT.contact.address}</p>
            <p>{SITE_CONTENT.contact.hours}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="md:col-span-2 rounded-2xl border border-[#c59d5f]/40 bg-white/90 p-6 space-y-4">
          {/* Honeypot field for spam protection */}
          <div className="hidden" aria-hidden="true">
            <label>
              Website
              <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm space-y-1">
              <span className="font-semibold text-[#3a2e26]">Full Name *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-[#c59d5f]/50 bg-[#fcf9f2] px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[#8c6239]"
              />
            </label>
            <label className="block text-sm space-y-1">
              <span className="font-semibold text-[#3a2e26]">Phone Number *</span>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 ..."
                className="w-full rounded-lg border border-[#c59d5f]/50 bg-[#fcf9f2] px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[#8c6239]"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm space-y-1">
              <span className="font-semibold text-[#3a2e26]">Email *</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[#c59d5f]/50 bg-[#fcf9f2] px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[#8c6239]"
              />
            </label>
            <label className="block text-sm space-y-1">
              <span className="font-semibold text-[#3a2e26]">Event Type *</span>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="w-full rounded-lg border border-[#c59d5f]/50 bg-[#fcf9f2] px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[#8c6239]"
              >
                <option value="Wedding">Wedding</option>
                <option value="Corporate">Corporate</option>
                <option value="Spiritual">Spiritual</option>
                <option value="Other">Other</option>
              </select>
            </label>
            <label className="block text-sm space-y-1">
              <span className="font-semibold text-[#3a2e26]">Approx. Guests</span>
              <input
                type="text"
                value={guestCount}
                onChange={(e) => setGuestCount(e.target.value)}
                placeholder="e.g. 500"
                className="w-full rounded-lg border border-[#c59d5f]/50 bg-[#fcf9f2] px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[#8c6239]"
              />
            </label>
          </div>

          <label className="block text-sm space-y-1">
            <span className="font-semibold text-[#3a2e26]">Message *</span>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-[#c59d5f]/50 bg-[#fcf9f2] px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[#8c6239]"
            />
          </label>

          <label className="flex items-start gap-2.5 text-sm text-[#3a2e26]/90">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#8c6239]"
            />
            <span>I consent to Aamantra™ storing this inquiry so the team can contact me about my event.</span>
          </label>

          {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          {success && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{success}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-full bg-[#8c6239] px-7 py-2.5 font-[family-name:var(--font-cinzel)] text-xs font-semibold tracking-wider text-white hover:bg-[#c59d5f] disabled:opacity-50 transition cursor-pointer"
          >
            {submitting ? "Submitting..." : "Send Inquiry"}
          </button>
        </form>
      </div>
    </div>
  );
}
