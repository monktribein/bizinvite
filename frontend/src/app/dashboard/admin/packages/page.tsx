"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert, Plus, CheckCircle2, Layers, Sliders, Package as PackageIcon, ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { billingPackageApi } from "@/lib/api/billing";
import {
  formatPaiseToInr,
  type AdminPackage,
  type CategoryStatus,
  type FeatureDevStatus,
  type FeatureMasterItem,
  type PackageCategory,
} from "@/types/billing";

type Tab = "packages" | "categories" | "features";

export default function AdminPackagesPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("packages");
  const [categories, setCategories] = useState<PackageCategory[]>([]);
  const [packages, setPackages] = useState<AdminPackage[]>([]);
  const [features, setFeatures] = useState<FeatureMasterItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [form, setForm] = useState({
    categoryCode: "WED",
    code: "",
    name: "",
    shortDescription: "",
    priceInr: "999",
    billingType: "one_time" as "free" | "one_time" | "monthly" | "annual",
    validityValue: "30",
    maxEvents: "1",
    maxFunctions: "3",
    maxGuestContacts: "100",
    includedWhatsAppCredits: "200",
    maxOrganizerLogins: "1",
  });

  const isPlatformAdmin = user?.role === "PLATFORM_SUPER_ADMIN";

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cats, pkgs, feats] = await Promise.all([
        billingPackageApi.listAdminCategories(),
        billingPackageApi.listAdminPackages(),
        billingPackageApi.listFeatureMaster(),
      ]);
      setCategories(cats.data ?? []);
      setPackages(pkgs.data ?? []);
      setFeatures(feats.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load package catalog");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isPlatformAdmin) void loadAll();
    else setLoading(false);
  }, [isPlatformAdmin]);

  if (!isPlatformAdmin) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
        <h1 className="text-xl font-bold text-slate-900">Super Admin Access Required</h1>
        <p className="text-sm text-slate-600">
          Package catalog, pricing, and Feature Master controls are restricted to Platform Super Admins.
        </p>
      </div>
    );
  }

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const pricePaise = Math.round(Number(form.priceInr || 0) * 100);
      await billingPackageApi.createAdminPackage({
        categoryCode: form.categoryCode,
        code: form.code,
        name: form.name,
        shortDescription: form.shortDescription,
        standardPricePaise: pricePaise,
        sellingPricePaise: pricePaise,
        billingType: form.billingType,
        validityValue: Number(form.validityValue),
        limits: {
          maxEvents: Number(form.maxEvents),
          maxFunctions: Number(form.maxFunctions),
          maxGuestContacts: Number(form.maxGuestContacts),
          includedWhatsAppCredits: Number(form.includedWhatsAppCredits),
          maxOrganizerLogins: Number(form.maxOrganizerLogins),
        },
      });
      setMessage("Draft package created.");
      setShowCreate(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create package");
    }
  };

  const handlePublishVersion = async (versionId: string) => {
    setError(null);
    setMessage(null);
    try {
      await billingPackageApi.publishVersion(versionId);
      setMessage("Package version published.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish version");
    }
  };

  const handleToggleVisibility = async (pkg: AdminPackage) => {
    try {
      await billingPackageApi.updateAdminPackage(pkg.id, { publicVisibility: !pkg.publicVisibility });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update visibility");
    }
  };

  const handleCategoryStatus = async (code: string, status: CategoryStatus) => {
    try {
      await billingPackageApi.updateCategoryStatus(code, status);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update category");
    }
  };

  const handleFeatureStatus = async (key: string, developmentStatus: FeatureDevStatus) => {
    try {
      await billingPackageApi.updateFeatureStatus(key, developmentStatus);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update feature");
    }
  };

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Package &amp; Feature Master</h1>
          <p className="text-sm text-slate-600">
            Configure commercial categories, dynamic package versions (stored in paise), and feature availability.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/admin/commercial"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Commercial Dashboard
          </Link>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" /> New Package
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {message}
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreatePackage} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs text-slate-900">
          <h2 className="text-base font-semibold text-slate-900">Create Draft Package</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Package Category</span>
              <select
                value={form.categoryCode}
                onChange={(e) => setForm({ ...form, categoryCode: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {(categories.length > 0
                  ? categories
                  : [
                      { code: "WED", name: "Aamantra Wedding™" },
                      { code: "PTY", name: "Aamantra Celebration™" },
                      { code: "FAM", name: "Aamantra Family™" },
                      { code: "PRO", name: "Aamantra Pro™" },
                      { code: "COR", name: "Aamantra Corporate™" },
                      { code: "SPR", name: "Aamantra Spiritual™" },
                      { code: "CON", name: "Aamantra Concierge™" },
                    ]
                ).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Package Code</span>
              <input
                required
                placeholder="e.g. WED-07"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Package Name</span>
              <input
                required
                placeholder="e.g. Wedding Gold"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Selling Price (₹ INR, excl. GST)</span>
              <input
                required
                type="number"
                min="0"
                placeholder="e.g. 999"
                value={form.priceInr}
                onChange={(e) => setForm({ ...form, priceInr: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Max Guest Contacts</span>
              <input
                required
                type="number"
                min="1"
                placeholder="e.g. 100"
                value={form.maxGuestContacts}
                onChange={(e) => setForm({ ...form, maxGuestContacts: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Included WhatsApp Credits</span>
              <input
                required
                type="number"
                min="0"
                placeholder="e.g. 200"
                value={form.includedWhatsAppCredits}
                onChange={(e) => setForm({ ...form, includedWhatsAppCredits: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
              Save Draft
            </button>
          </div>
        </form>
      )}

      <div className="flex gap-2 border-b border-slate-200">
        {[
          { id: "packages", label: "Packages & Versions", icon: PackageIcon },
          { id: "categories", label: "Categories", icon: Layers },
          { id: "features", label: "Feature Master", icon: Sliders },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as Tab)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium ${
                tab === t.id ? "border-indigo-600 text-indigo-600" : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="text-sm text-slate-500">Loading...</div>
      ) : tab === "packages" ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Package</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Guests / Credits</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Public</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {packages.map((pkg) => {
                const latest = pkg.versions[0];
                return (
                  <tr key={pkg.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{pkg.code}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{pkg.name}</td>
                    <td className="px-4 py-3 text-slate-600">{pkg.categoryCode}</td>
                    <td className="px-4 py-3 font-semibold">{latest ? formatPaiseToInr(latest.sellingPricePaise) : "—"}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {latest ? `${latest.limits.maxGuestContacts} guests • ${latest.limits.includedWhatsAppCredits} credits` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {pkg.status} ({latest?.versionLabel ?? "—"})
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => handleToggleVisibility(pkg)}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          pkg.publicVisibility ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {pkg.publicVisibility ? "Visible" : "Hidden"}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      {latest && latest.status === "draft" && (
                        <button
                          onClick={() => handlePublishVersion(latest.id)}
                          className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          Publish {latest.versionLabel}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : tab === "categories" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <div key={cat.code} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-indigo-600">{cat.code}</span>
                <select
                  value={cat.status}
                  onChange={(e) => handleCategoryStatus(cat.code, e.target.value as CategoryStatus)}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  <option value="active">active</option>
                  <option value="configurable">configurable</option>
                  <option value="future">future</option>
                  <option value="inactive">inactive</option>
                </select>
              </div>
              <h3 className="font-semibold text-slate-900">{cat.name}</h3>
              <p className="text-xs text-slate-500">Billing: {cat.billingModel}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Feature Key</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Development Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {features.map((f) => (
                <tr key={f.key}>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{f.key}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{f.name}</td>
                  <td className="px-4 py-2.5 text-slate-500">{f.category}</td>
                  <td className="px-4 py-2.5">
                    <select
                      value={f.developmentStatus}
                      onChange={(e) => handleFeatureStatus(f.key, e.target.value as FeatureDevStatus)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="AVAILABLE">AVAILABLE</option>
                      <option value="NOT_AVAILABLE">NOT_AVAILABLE</option>
                      <option value="IN_DEVELOPMENT">IN_DEVELOPMENT</option>
                      <option value="TESTING">TESTING</option>
                      <option value="MAINTENANCE">MAINTENANCE</option>
                      <option value="DEPRECATED">DEPRECATED</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
