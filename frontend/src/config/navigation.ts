import {
  LayoutDashboard,
  Calendar,
  Users,
  Send,
  CheckSquare,
  BellRing,
  QrCode,
  ScanLine,
  BarChart3,
  Settings,
  Package,
  LifeBuoy,
  Headset,
  CreditCard,
  Car,
  Contact,
  Clapperboard,
} from "lucide-react";
import { Permission } from "@/types/auth";

export interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  requiredPermission?: Permission;
  platformAdminOnly?: boolean;
}

export const NAVIGATION_ITEMS: NavItem[] = [
  {
    title: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "Events",
    href: "/dashboard/events",
    icon: Calendar,
    requiredPermission: "events:view",
  },
  {
    title: "Guests",
    href: "/dashboard/guests",
    icon: Users,
    requiredPermission: "guests:view",
  },
  {
    title: "Invitations",
    href: "/dashboard/campaigns",
    icon: Send,
    requiredPermission: "campaigns:view",
  },
  {
    title: "Cards & Videos",
    href: "/dashboard/media",
    icon: Clapperboard,
    requiredPermission: "campaigns:view",
  },
  {
    title: "RSVP",
    href: "/dashboard/rsvp",
    icon: CheckSquare,
    requiredPermission: "rsvp:view",
  },
  {
    title: "Logistics & Travel",
    href: "/dashboard/logistics",
    icon: Car,
    requiredPermission: "rsvp:view",
  },
  {
    title: "Reminders",
    href: "/dashboard/reminders",
    icon: BellRing,
    requiredPermission: "reminders:view",
  },
  {
    title: "Digital Passes",
    href: "/dashboard/passes",
    icon: QrCode,
    requiredPermission: "passes:manage",
  },
  {
    title: "Check-in",
    href: "/dashboard/check-in",
    icon: ScanLine,
    requiredPermission: "checkin:perform",
    badge: "Live",
  },
  {
    title: "Reports",
    href: "/dashboard/reports",
    icon: BarChart3,
    requiredPermission: "reports:view",
  },
  {
    title: "Settings",
    href: "/dashboard/settings",
    icon: Settings,
    requiredPermission: "settings:manage",
  },
  {
    title: "Package & Billing",
    href: "/dashboard/billing",
    icon: CreditCard,
  },
  {
    title: "Support",
    href: "/dashboard/support",
    icon: LifeBuoy,
  },
  {
    title: "Customers (Admin)",
    href: "/dashboard/admin/customers",
    icon: Contact,
    platformAdminOnly: true,
  },
  {
    title: "Packages (Admin)",
    href: "/dashboard/admin/packages",
    icon: Package,
    platformAdminOnly: true,
  },
  {
    title: "Support Desk (Admin)",
    href: "/dashboard/admin/support",
    icon: Headset,
    platformAdminOnly: true,
  },
];
