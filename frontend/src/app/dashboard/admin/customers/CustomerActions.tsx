"use client";

import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiClient, ApiError } from "@/lib/api/client";
import { billingPackageApi } from "@/lib/api/billing";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import type { Customer } from "./page";

export type CustomerAction = "contact" | "plan" | "status" | "delete";

const TITLES: Record<CustomerAction, string> = {
  contact: "Edit email and mobile",
  plan: "Edit plan",
  status: "Change account status",
  delete: "Delete customer",
};

export function CustomerActionModal({
  type,
  customer,
  onClose,
  onDone,
}: {
  type: CustomerAction;
  customer: Customer;
  onClose: () => void;
  onDone: () => void;
}) {
  const [email, setEmail] = useState(customer.ownerEmail ?? "");
  const [mobile, setMobile] = useState(customer.ownerMobile ?? "");
  const [packageId, setPackageId] = useState(customer.packageId ?? "");
  const [expiresOn, setExpiresOn] = useState(customer.periodEnd?.slice(0, 10) ?? "");
  const [credits, setCredits] = useState("0");
  const [confirmName, setConfirmName] = useState("");
  const activate = customer.orgStatus === "suspended";

  const packages = useQuery({
    queryKey: ["admin-customer-packages"],
    enabled: type === "plan",
    queryFn: async () => (await billingPackageApi.listPublicPackages()).data ?? [],
  });

  const save = useMutation({
    mutationFn: async () => {
      const base = `/api/v1/billing/admin/organizations/${customer.id}`;
      if (type === "contact") await apiClient.patch(`${base}/contact`, { email, mobile });
      else if (type === "plan") await apiClient.put(`${base}/plan`, { packageId, expiresOn, addCredits: Number(credits) || 0 });
      else if (type === "status") await apiClient.patch(`${base}/status`, { status: activate ? "active" : "suspended" });
      else await apiClient.post(`${base}/delete`, { confirmName });
    },
    onSuccess: onDone,
  });

  const error = save.error;
  const message = error instanceof ApiError && error.fields ? Object.values(error.fields).flat().join(" ") : error?.message;

  return (
    <Modal isOpen onClose={onClose} title={TITLES[type]} description={customer.name} maxWidth="md">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        {type === "contact" && (
          <>
            <Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} helperText="The owner signs in with this address." />
            <Input label="Mobile" type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} />
          </>
        )}
        {type === "plan" && (
          <>
            <Select label="Plan" required value={packageId} onChange={(e) => setPackageId(e.target.value)}>
              <option value="">Choose a plan</option>
              {packages.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Input label="Expires on" type="date" required value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
            <Input
              label="Add WhatsApp credits"
              type="number"
              min={0}
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
              helperText={`Current balance: ${customer.availableCredits}. Changing the plan here takes no payment.`}
            />
          </>
        )}
        {type === "status" && (
          <p className="text-sm text-slate-700">
            {activate
              ? "The customer's team will be able to sign in again."
              : "The customer's team will be signed out and unable to sign in until you activate the account. No data is removed."}
          </p>
        )}
        {type === "delete" && (
          <>
            <p className="text-sm text-slate-700">
              This permanently deletes the logins, events, guests and invitations of this customer. It cannot be undone. Payment
              records are kept. To only block access, use Deactivate.
            </p>
            <Input label={`Type "${customer.name}" to confirm`} value={confirmName} onChange={(e) => setConfirmName(e.target.value)} />
          </>
        )}

        {message && (
          <p role="alert" className="text-xs font-medium text-rose-700">
            {message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={type === "delete" ? "danger" : "primary"}
            isLoading={save.isPending}
            disabled={type === "delete" && confirmName.trim() !== customer.name}
          >
            {type === "delete" ? "Delete permanently" : type === "status" ? (activate ? "Activate" : "Deactivate") : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
