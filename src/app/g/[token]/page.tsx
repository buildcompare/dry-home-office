import { notFound } from "next/navigation";
import { after } from "next/server";
import GuaranteeCertificate from "@/components/GuaranteeCertificate";
import PrintButton from "@/components/PrintButton";
import { createAdminClient } from "@/lib/supabase/admin";
import { logPublicView } from "@/lib/activity";
import {
  guaranteeCertificateFromSource,
  loadGuaranteePdfSourceByToken,
} from "@/lib/guarantee-pdf";

type CustomerGuaranteePageProps = {
  params: Promise<{
    token: string;
  }>;
};

export default async function CustomerGuaranteePage({
  params,
}: CustomerGuaranteePageProps) {
  const { token } = await params;

  const supabase =
    createAdminClient();

  const source =
    await loadGuaranteePdfSourceByToken(
      supabase,
      token
    );

  if (!source) {
    notFound();
  }

  const guarantee =
    source.guarantee;

  const certificate =
    guaranteeCertificateFromSource(
      source
    );

  /*
   * Activity feed: log the view after the response is sent (first view,
   * then at most hourly). Never affects the page.
   */
  const firstView = !guarantee.viewed_at;
  const viewedId = String(
    guarantee.id
  );

  after(() =>
    logPublicView(supabase, "guarantee", viewedId, {
      firstView,
    })
  );

  /*
   * Record first customer view.
   */
  if (!guarantee.viewed_at) {
    await supabase
      .from("guarantees")
      .update({
        viewed_at:
          new Date().toISOString(),

        status:
          guarantee.status ===
          "Issued"
            ? "Viewed"
            : guarantee.status,
      })
      .eq(
        "id",
        viewedId
      );
  }

  const expired =
    guarantee.expiry_date
      ? new Date(
          `${guarantee.expiry_date}T23:59:59`
        ) <
        new Date()
      : false;

  const notice =
    guarantee.status ===
    "Cancelled"
      ? "This guarantee has been cancelled."
      : expired
        ? "This guarantee has expired."
        : null;

  return (
    <main className="min-h-screen bg-slate-100 px-3 py-6 sm:px-6 lg:px-8 print:bg-white print:p-0">
      <div className="mx-auto max-w-[860px]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <p className="text-sm font-semibold text-slate-600">
            Your guarantee {guarantee.guarantee_number}
          </p>

          <PrintButton />
        </div>

        {notice && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 print:hidden">
            {notice}
          </p>
        )}

        <GuaranteeCertificate
          certificate={certificate}
        />

        <p className="mt-4 text-center text-xs text-slate-500 print:hidden">
          Please keep this certificate with your property records.
        </p>
      </div>
    </main>
  );
}
