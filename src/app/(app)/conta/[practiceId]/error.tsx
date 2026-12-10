"use client";

import { ErrorScreen, type ErrorPageProps } from "@/components/error-screen";

/** Inside an account, under its layout: the menu stays, so the person can go elsewhere. */
export default function PracticeError(props: ErrorPageProps) {
  return <ErrorScreen {...props} />;
}
