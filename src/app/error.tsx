"use client";

import { ErrorScreen, type ErrorPageProps } from "@/components/error-screen";

/** Any page outside an account: the login, an invitation, the public pages. */
export default function AppError(props: ErrorPageProps) {
  return <ErrorScreen {...props} />;
}
