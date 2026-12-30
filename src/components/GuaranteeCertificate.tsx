import type { ReactNode } from "react";
import Image from "next/image";

import {
  CERTIFICATE_SECTION_TITLES,
  type GuaranteeCertificate as Certificate,
} from "@/lib/guarantee-certificate";

/*
 * On-screen version of the customer guarantee certificate. Same content
 * and layout as the PDF (GuaranteePdfDocument), both fed by
 * buildGuaranteeCertificate. All sizes are in em of the 9pt PDF body so
 * the page scales as one. Used by the customer page (/g/[token]) and
 * the office view (/guarantees/[id]). The company street address and
 * incorporation date are deliberately not shown.
 */

const RED = "#be1e2d";
const ORANGE = "#f29e23";

const FONT =
  'Carlito, Calibri, "Segoe UI", "Helvetica Neue", Arial, sans-serif';

export default function GuaranteeCertificate({
  certificate,
}: {
  certificate: Certificate;
}) {
  const { company } = certificate;

  return (
    <>
      {/* A4 when printed from the browser */}
      <style>{`
        @font-face { font-family: "Carlito"; src: url("/fonts/Carlito-Regular.ttf") format("truetype"); font-weight: 400; font-display: swap; }
        @font-face { font-family: "Carlito"; src: url("/fonts/Carlito-Bold.ttf") format("truetype"); font-weight: 700; font-display: swap; }
        @media print {
          @page { size: A4; margin: 0; }
          html, body { background: #fff !important; }
          .dh-certificate, .dh-certificate * {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      <article
        className="dh-certificate mx-auto w-full max-w-[860px] bg-white p-[3.2%] text-[12px] leading-[1.22] text-[#333333] shadow-sm sm:text-[13.5px] print:max-w-none print:p-[8.5mm] print:text-[9pt] print:shadow-none"
        style={{ fontFamily: FONT }}
      >
        <div
          className="border-[1.5px] px-[1.2em] pb-[2.4em] pt-[2.6em] sm:px-[5.5%] print:px-[11.5mm] print:pb-[0.5em] print:pt-[1.2em]"
          style={{ borderColor: RED }}
        >
          {/* HEADER */}
          <header className="flex flex-col items-center gap-[0.6em] sm:flex-row sm:items-center sm:gap-[1em]">
            <div className="w-[45%] max-w-[150px] shrink-0 sm:w-[24%] sm:max-w-none">
              <Image
                src="/dryhome-comfortaa-stacked-light.png"
                alt={company.name}
                width={800}
                height={562}
                priority
                className="h-auto w-full max-w-[94pt]"
              />
            </div>

            <div className="w-full text-center sm:flex-1 sm:text-right">
              <p
                className="text-[1.6em] font-bold leading-[1.22] sm:text-[1.89em]"
                style={{ color: RED }}
              >
                {company.name}
              </p>
              <p className="mt-[0.2em] flex flex-wrap justify-center text-[0.8em] sm:block sm:text-right sm:text-[0.944em]">
                <span className="whitespace-nowrap">Tel {company.phone}</span>
                <Divider />
                <span className="whitespace-nowrap">{company.email}</span>
                <Divider />
                <span className="whitespace-nowrap">{company.website}</span>
              </p>
            </div>
          </header>

          <div
            className="mb-[0.55em] mt-[0.45em] border-b-[3px]"
            style={{ borderColor: ORANGE }}
          />

          <div
            className="border-b-[3px] py-[0.3em] text-center"
            style={{ backgroundColor: RED, borderColor: ORANGE }}
          >
            <h1 className="text-[1.5em] font-bold leading-[1.22] text-white sm:text-[2.11em]">
              CERTIFICATE OF GUARANTEE
            </h1>
          </div>

          <p
            className="mb-[0.3em] mt-[0.1em] text-center text-[1.05em] font-bold sm:text-[1.333em]"
            style={{ color: ORANGE }}
          >
            {certificate.subtitle}
          </p>

          {/* DETAILS */}
          <div
            className="border-l border-t"
            style={{ borderColor: ORANGE }}
          >
            {certificate.rows.map((row, rowIndex) => (
              <div
                key={rowIndex}
                className="grid grid-cols-[36%_64%] sm:grid-cols-[17.6%_42.3%_17.6%_22.5%]"
              >
                {row.flatMap((item, itemIndex) => [
                  <div
                    key={`l${itemIndex}`}
                    className="border-b border-r px-[0.6em] py-[0.14em] font-bold"
                    style={{
                      borderColor: ORANGE,
                      backgroundColor: "#fdf1de",
                      color: RED,
                    }}
                  >
                    {item.label}
                  </div>,
                  <div
                    key={`v${itemIndex}`}
                    className={`border-b border-r px-[0.6em] py-[0.14em] ${
                      item.strong ? "text-[1.11em] font-bold" : ""
                    }`}
                    style={{
                      borderColor: ORANGE,
                      color: item.strong ? RED : undefined,
                    }}
                  >
                    {item.value}
                  </div>,
                ])}
              </div>
            ))}
          </div>

          <p className="mt-[0.7em]">{certificate.intro}</p>

          {certificate.customerMessage ? (
            <p className="mt-[0.4em] whitespace-pre-wrap italic">
              {certificate.customerMessage}
            </p>
          ) : null}

          {certificate.works.length > 0 ? (
            <Section title={CERTIFICATE_SECTION_TITLES.works}>
              <ol className="list-none">
                {certificate.works.map((work, index) => (
                  <li key={index} className="flex">
                    <span className="w-[2em] shrink-0">{index + 1}.</span>
                    <span>
                      {work.lead ? <strong>{work.lead}</strong> : null}
                      {work.text}
                    </span>
                  </li>
                ))}
              </ol>
            </Section>
          ) : null}

          <Section title={CERTIFICATE_SECTION_TITLES.guarantee}>
            <Bullets items={certificate.guarantees} />
          </Section>

          <Section title={CERTIFICATE_SECTION_TITLES.claim}>
            <ul className="list-none">
              <Bullet>{certificate.claim.text}</Bullet>
              <Bullet>
                {certificate.claim.insurerLead}
                <strong>{certificate.claim.insurer}</strong>
              </Bullet>
            </ul>
          </Section>

          <Section title={CERTIFICATE_SECTION_TITLES.notCovered}>
            <p>{certificate.notCoveredIntro}</p>
            <Bullets items={certificate.notCovered} />
          </Section>

          <Section title={CERTIFICATE_SECTION_TITLES.aftercare}>
            <Bullets items={certificate.aftercare} />
          </Section>

          <Section title={CERTIFICATE_SECTION_TITLES.legal}>
            <p>{certificate.legalRights}</p>
          </Section>

          {/* SIGNATURES */}
          <div className="mt-[0.9em] grid gap-[1.2em] sm:grid-cols-2">
            <div className="px-[0.6em]">
              <p className="font-bold" style={{ color: RED }}>
                Signed for and on behalf of {company.name}
              </p>
              <p className="relative mt-[1.9em] print:mt-[0.6em]">
                Signature: ______________________________
                {/*
                  James Telford's signature, about 47 mm (133 pt) wide, with
                  the baseline of the script resting on the underscore line.
                */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/signature-james-telford.png"
                  alt=""
                  aria-hidden="true"
                  width={1104}
                  height={155}
                  className="pointer-events-none absolute left-[4.44em] top-[-0.55em] w-[14.8em] max-w-none"
                />
              </p>
              <p>Name: {company.signatoryName}</p>
              <p>Position: {company.signatoryPosition}</p>
              <p>Date: {certificate.signedDate}</p>
            </div>

            <div className="px-[0.6em]">
              <p className="font-bold" style={{ color: RED }}>
                Customer
              </p>
              <p className="mt-[3.1em] print:mt-[2em]">
                Signature: ______________________________
              </p>
              <p>Name: {certificate.customerName}</p>
              <p className="mt-[1.2em] print:mt-[0.6em]">Date: ________________________</p>
            </div>
          </div>

          <p className="mt-[2.4em] whitespace-pre-wrap text-center print:mt-[0.6em] text-[0.889em]">
            {certificate.footer}
          </p>
        </div>
      </article>
    </>
  );
}

function Divider() {
  return (
    <span aria-hidden="true" className="mx-[0.5em] sm:mx-[0.7em]">
      |
    </span>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-[0.55em] break-inside-avoid">
      <h2
        className="mb-[0.2em] border-b-[0.75pt] pb-[0.1em] text-[1.11em] font-bold uppercase leading-[1.22]"
        style={{ color: RED, borderColor: ORANGE }}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="list-none">
      {items.map((text, index) => (
        <Bullet key={index}>{text}</Bullet>
      ))}
    </ul>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return (
    <li className="flex">
      <span aria-hidden="true" className="w-[2em] shrink-0">
        •
      </span>
      <span>{children}</span>
    </li>
  );
}
