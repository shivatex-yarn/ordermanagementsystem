/**
 * Role helpers:
 *   SUPER_ADMIN — adds team members, maps them to divisions, approves division access
 *   MANAGING_DIRECTOR / ACCOUNTS — read-only overview of every enquiry
 *   MARKETING   — logs enquiries, then adds pricing, sample details and client feedback
 *   SALES       — legacy role (same pricing rights); no longer used day to day
 *   HEAD        — Division head: read-only view of every enquiry in their divisions, with client feedback
 */
import type { Role } from "@prisma/client";

export const isAdmin = (r?: Role | null) => r === "SUPER_ADMIN";
export const isMarketing = (r?: Role | null) => r === "MARKETING";
export const isMD = (r?: Role | null) => r === "MANAGING_DIRECTOR";
export const isAccounts = (r?: Role | null) => r === "ACCOUNTS";
/** Read-only people who see every division. */
export const isViewer = (r?: Role | null) => r === "MANAGING_DIRECTOR" || r === "ACCOUNTS";
export const isSales = (r?: Role | null) => r === "SALES";
export const isHead = (r?: Role | null) => r === "HEAD";
/** Roles limited to the divisions mapped to them on the Team page. */
export const isDivisionScoped = (r?: Role | string | null) => r === "MARKETING" || r === "SALES" || r === "HEAD";
/** Who sees the latest client feedback column on the Enquiries list. */
export const seesClientFeedback = (r?: Role | null) => r === "MANAGING_DIRECTOR" || r === "HEAD";

/** Who may log a new enquiry. */
export const canCreateEnquiry = (r?: Role | null) => r === "MARKETING" || r === "SUPER_ADMIN";
/** Who may add pricing, sample details and client feedback. */
export const canPrice = (r?: Role | null) => r === "MARKETING" || r === "SALES" || r === "SUPER_ADMIN";

export function defaultLandingPath(role?: Role | null): string {
  if (role === "ACCOUNTS") return "/accounts";
  if (role === "MANAGING_DIRECTOR") return "/md";
  if (role === "HEAD") return "/head";
  return role === "SUPER_ADMIN" ? "/overview" : "/dashboard";
}

export function roleLabel(role?: Role | null): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "Super admin";
    case "MANAGING_DIRECTOR":
      return "Managing director";
    case "ACCOUNTS":
      return "Accounts";
    case "MARKETING":
      return "Marketing";
    case "SALES":
      return "Sales";
    case "HEAD":
      return "Division head";
    default:
      return "Unknown";
  }
}

export const ASSIGNABLE_ROLES: { value: Role; label: string }[] = [
  { value: "MARKETING", label: "Marketing" },
  { value: "SALES", label: "Sales" },
  { value: "MANAGING_DIRECTOR", label: "Managing director" },
  { value: "ACCOUNTS", label: "Accounts" },
  { value: "HEAD", label: "Division head" },
];
