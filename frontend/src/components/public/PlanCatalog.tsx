"use client";
import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { billingPackageApi } from "@/lib/api/billing";
import type { PublicPackage } from "@/types/billing";
import styles from "./PlanCatalog.module.css";

function price(pkg: PublicPackage, hindi: boolean) {
  const { sellingPricePaise, currency } = pkg.version;
  if (sellingPricePaise === 0) return hindi ? "निःशुल्क" : "Free";
  return (sellingPricePaise / 100).toLocaleString("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
  });
}

export default function PlanCatalog({
  hindi,
  compare = false,
}: {
  hindi: boolean;
  compare?: boolean;
}) {
  const t = (hi: string, en: string) => (hindi ? hi : en);
  const [category, setCategory] = useState("");
  const [id, setId] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (id) dialog.current?.showModal();
  }, [id]);
  const catalog = useQuery({
    queryKey: ["public-packages"],
    queryFn: async () => {
      const categories =
        (await billingPackageApi.listPublicCategories()).data ?? [];
      const packages =
        (await billingPackageApi.listPublicPackages()).data ?? [];
      return {
        categories: categories.filter((c) =>
          packages.some((p) => p.categoryCode === c.code),
        ),
        packages,
      };
    },
  });
  const detail = useQuery({
    queryKey: ["public-package", id],
    enabled: !!id,
    queryFn: async () => {
      const result = await billingPackageApi.getPublicPackage(id);
      if (!result.data) throw new Error("Missing package");
      return result.data;
    },
  });
  const categories = catalog.data?.categories ?? [];
  const active = categories.find((c) => c.code === category) ?? categories[0];
  const packages =
    catalog.data?.packages.filter((p) => p.categoryCode === active?.code) ?? [];
  const retry = (reload: () => void) => (
    <p role="alert">
      {t("प्लान लोड नहीं हुआ।", "Unable to load plans.")}{" "}
      <button className="underline cursor-pointer" onClick={reload}>
        {t("फिर कोशिश करें", "Try again")}
      </button>
    </p>
  );
  const loading = (
    <p role="status">{t("प्लान लोड हो रहे हैं…", "Loading plans…")}</p>
  );
  const count = (value: number) =>
    value < 0 ? t("असीमित", "Unlimited") : value.toLocaleString("en-IN");
  const labels: Record<string, string> = {
    WED: t("विवाह", "Wedding"),
    PTY: t("उत्सव", "Celebrations"),
    COR: t("कॉर्पोरेट", "Corporate"),
    SPR: t("धार्मिक", "Spiritual"),
  };
  const cadence = {
    free: t("निःशुल्क", "Free"),
    one_time: t("एक बार भुगतान", "One-time"),
    monthly: t("मासिक", "Monthly"),
    annual: t("वार्षिक", "Annual"),
  };
  function validity({ version: v }: PublicPackage) {
    const units = { days: "दिन", months: "महीने", years: "वर्ष" };
    return (
      v.validityValue +
      " " +
      (hindi
        ? units[v.validityUnit]
        : v.validityValue === 1
          ? v.validityUnit.slice(0, -1)
          : v.validityUnit)
    );
  }
  function limits(pkg: PublicPackage, full = false) {
    const l = pkg.version.limits;
    const rows = [
      [t("अतिथि", "Guest contacts"), count(l.maxGuestContacts)],
      [
        t("WhatsApp क्रेडिट", "WhatsApp credits"),
        count(l.includedWhatsAppCredits),
      ],
      [t("समारोह", "Functions"), count(l.maxFunctions)],
      [t("वैधता", "Validity"), validity(pkg)],
    ];
    if (full)
      rows.push(
        [t("आयोजन", "Events"), count(l.maxEvents)],
        [t("आयोजक लॉगिन", "Organizer logins"), count(l.maxOrganizerLogins)],
        [t("टीम सदस्य", "Team members"), count(l.maxTeamMembers)],
        [t("सहायता", "Support"), pkg.version.supportLevel],
      );
    if (full && l.includedSupportHours)
      rows.push([
        t("सहायता के घंटे", "Support hours"),
        String(l.includedSupportHours),
      ]);
    if (full && l.physicalExecutiveDays)
      rows.push([
        t("स्थल पर सहायता के दिन", "On-site support days"),
        String(l.physicalExecutiveDays),
      ]);
    return (
      <dl className={styles.limits}>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    );
  }
  const pkg = detail.data;
  return (
    <div className={styles.catalog}>
      {catalog.isError ? (
        retry(() => catalog.refetch())
      ) : catalog.isPending ? (
        loading
      ) : !active ? (
        <p>
          {t(
            "अभी कोई प्लान प्रकाशित नहीं है।",
            "No plans are currently published.",
          )}
        </p>
      ) : (
        <>
          <div className={styles.tabs}>
            {categories.map((c) => (
              <button
                key={c.code}
                aria-pressed={active.code === c.code}
                onClick={() => setCategory(c.code)}
              >
                {labels[c.code] ?? c.name}
              </button>
            ))}
          </div>
          <div className={styles.grid}>
            {packages.map((plan) => (
              <article className={styles.card} key={plan.id}>
                <h3>{plan.name}</h3>
                {plan.recommended && (
                  <small>{t("अनुशंसित", "Recommended")}</small>
                )}
                <strong>{price(plan, hindi)}</strong>
                {compare ? (
                  <>
                    {limits(plan)}
                    <p>{plan.shortDescription}</p>
                    <ul>
                      {plan.features.map((f) => (
                        <li key={f.key}>✓ {f.name}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>
                    {count(plan.version.limits.maxGuestContacts)}{" "}
                    {t("अतिथि", "guests")} · {validity(plan)}
                  </p>
                )}
                <button
                  aria-label={t("विवरण देखें", "View details") + " — " + plan.name}
                  onClick={() => {
                    setId(plan.id);
                  }}
                >
                  {t("प्लान का विवरण", "View plan details")} →
                </button>
              </article>
            ))}
          </div>
          <p className="mt-3 text-xs">
            {t("लागू GST अतिरिक्त है।", "Applicable GST is extra.")}
          </p>
        </>
      )}
      {id &&
        createPortal(
          <dialog
            lang={hindi ? "hi" : "en"}
            ref={dialog}
            onClose={() => setId("")}
            aria-label={t("प्लान का विवरण", "Plan details")}
            className={styles.modal}
          >
            <div className={styles.top}>
              <b>{t("प्लान का विवरण", "Plan details")}</b>
              <button
                aria-label={t("बंद करें", "Close")}
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </div>
            <div className={styles.body}>
              {detail.isError ? (
                retry(() => detail.refetch())
              ) : !pkg ? (
                loading
              ) : (
                <>
                  <h2>{pkg.name}</h2>
                  <p>{pkg.description || pkg.shortDescription}</p>
                  <strong>{price(pkg, hindi)}</strong>{" "}
                  {pkg.version.sellingPricePaise > 0 && (
                    <>
                      · {cadence[pkg.version.billingType]} ·{" "}
                      {pkg.version.gstPercent}% GST {t("अतिरिक्त", "extra")}
                    </>
                  )}
                  {limits(pkg, true)}
                  {pkg.features.length > 0 && (
                    <>
                      <h3>{t("शामिल सुविधाएँ", "Included features")}</h3>
                      <ul>
                        {pkg.features.map((f) => (
                          <li key={f.key}>
                            <Check size={16} />
                            {f.name}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}
            </div>
            {pkg && !detail.isError && (
              <Link
                className={styles.start}
                href={"/signup?package=" + encodeURIComponent(pkg.id)}
                onClick={() => dialog.current?.close()}
              >
                {t("इस प्लान के साथ रजिस्टर करें", "Sign up with this plan")} →
              </Link>
            )}
          </dialog>,
          document.body,
        )}
    </div>
  );
}
