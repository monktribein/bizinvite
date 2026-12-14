"use client";

import { useEffect, useState } from "react";
import { billingPackageApi } from "@/lib/api/billing";

export interface EntitlementsState {
  status: string;
  isActive: boolean;
  planName?: string;
  packageCode?: string;
  versionLabel?: string;
  maxGuests: number | null;
  maxEvents: number | null;
  maxFunctions: number | null;
  maxOrganizerLogins: number | null;
  enabledFeatureKeys: string[];
  metrics: {
    guestContactsConsumed: number;
    invitedFamilies: number;
    totalInvitedIndividuals: number;
    confirmedIndividuals: number;
    actualAttendees: number;
  };
}

export function useEntitlements(eventId?: string) {
  const [data, setData] = useState<EntitlementsState | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    billingPackageApi
      .getEntitlements(eventId)
      .then((res) => {
        if (mounted && res.data) setData(res.data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [eventId]);

  const hasFeature = (key: string) => {
    if (!data) return true;
    if (!data.isActive) return false;
    if (data.enabledFeatureKeys.length === 0 && !data.packageCode) return true;
    return data.enabledFeatureKeys.includes(key.toUpperCase());
  };

  return { entitlements: data, loading, hasFeature };
}
