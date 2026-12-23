import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/ResetPasswordForm";

export const metadata: Metadata = { title: "Redefinir senha · Adega", referrer: "no-referrer" };

export default function ResetPasswordPage() {
  return <Suspense fallback={<main className="auth-screen">Carregando…</main>}><ResetPasswordForm /></Suspense>;
}
