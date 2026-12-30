import type { ComponentProps, ReactNode } from "react";
import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import {
  CERTIFICATE_SECTION_TITLES,
  type GuaranteeCertificate,
} from "@/lib/guarantee-certificate";

/*
 * Customer guarantee certificate PDF: one A4 page, thin red border,
 * logo and company line, red title band, orange details table and the
 * standard sections. Built by src/lib/guarantee-pdf.ts for both the
 * download route and the email attachment. The company street address
 * and incorporation date are deliberately not shown.
 */

export type GuaranteePdfDocumentProps = {
  logoDataUri?: string | null;
  /* James Telford's signature, drawn on the company signature line. */
  signatureDataUri?: string | null;
  certificate: GuaranteeCertificate;
  /* "Carlito" when the bundled font loaded, otherwise "Helvetica". */
  fontFamily?: string;
};

const ORANGE = "#F29E23";
const RED = "#BE1E2D";
const GREY = "#333333";
const LABEL_FILL = "#FDF1DE";

const styles = StyleSheet.create({
  page: {
    paddingTop: 37,
    paddingBottom: 56,
    paddingHorizontal: 57,
    fontSize: 9,
    color: GREY,
    backgroundColor: "#ffffff",
  },

  border: {
    position: "absolute",
    top: 24,
    left: 24,
    right: 24,
    bottom: 24,
    borderWidth: 1.5,
    borderColor: RED,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
  },

  headerLogoCell: {
    width: 119,
  },

  logo: {
    // Stacked Comfortaa logo (800x562), same width as before.
    width: 94,
    height: 66,
    objectFit: "contain",
  },

  headerText: {
    flex: 1,
    alignItems: "flex-end",
    paddingRight: 5.4,
  },

  companyName: {
    fontSize: 17,
    fontWeight: "bold",
    color: RED,
    marginBottom: 2,
  },

  contactLine: {
    fontSize: 8.5,
    color: GREY,
  },

  orangeRule: {
    marginTop: 4,
    borderBottomWidth: 3,
    borderBottomColor: ORANGE,
    marginBottom: 5,
  },

  titleBand: {
    backgroundColor: RED,
    borderBottomWidth: 3,
    borderBottomColor: ORANGE,
    paddingTop: 2,
    paddingBottom: 4,
    alignItems: "center",
  },

  titleText: {
    fontSize: 19,
    fontWeight: "bold",
    color: "#ffffff",
  },

  subtitle: {
    marginTop: 0.4,
    marginBottom: 2.4,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "bold",
    color: ORANGE,
  },

  table: {
    borderTopWidth: 0.5,
    borderLeftWidth: 0.5,
    borderColor: ORANGE,
  },

  tableRow: {
    flexDirection: "row",
  },

  cell: {
    paddingHorizontal: 5.4,
    paddingVertical: 1.25,
    borderRightWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: ORANGE,
    justifyContent: "center",
  },

  labelCell: {
    backgroundColor: LABEL_FILL,
  },

  labelText: {
    fontWeight: "bold",
    color: RED,
  },

  intro: {
    marginTop: 6,
  },

  /* No italic: only Carlito Regular and Bold are bundled, and asking for
     Carlito italic makes react-pdf throw "Could not resolve font". */
  customerMessage: {
    marginTop: 4,
  },

  heading: {
    marginTop: 5,
    marginBottom: 2,
    paddingBottom: 1,
    fontSize: 10,
    fontWeight: "bold",
    color: RED,
    textTransform: "uppercase",
    borderBottomWidth: 0.75,
    borderBottomColor: ORANGE,
  },

  listRow: {
    flexDirection: "row",
  },

  listMarker: {
    width: 18,
  },

  listBody: {
    flex: 1,
  },

  signatures: {
    flexDirection: "row",
    marginTop: 8,
  },

  signatureColumn: {
    width: "50%",
    paddingRight: 12,
    paddingLeft: 5.4,
  },

  signatureLine: {
    marginBottom: 2,
  },

  /*
   * James Telford's signature on the company signature line, about 47 mm
   * wide (as in the reference certificate). The image is placed so the
   * baseline of the script sits on the underscore line.
   */
  signatureImage: {
    position: "absolute",
    left: 40,
    top: -5,
    width: 133.2,
    height: 18.7,
  },

  signatureHeading: {
    fontWeight: "bold",
    color: RED,
    marginBottom: 2,
  },

  footer: {
    position: "absolute",
    bottom: 34,
    left: 57,
    right: 57,
    textAlign: "center",
    fontSize: 8,
    color: GREY,
  },
});

const COLUMN_WIDTHS = [85, 204, 85, 108];

/* Never hyphenate: email addresses and the like must wrap whole. */
const noHyphenation = (word: string) => [word];

/*
 * Every piece of text sets its own font size and line height. react-pdf
 * works a unitless line height out from the element's own font size, so
 * relying on the page-level values made big headings overlap and small
 * text double-spaced.
 */
const LINE_HEIGHT = 1.22;
const BASE_FONT_SIZE = 9;

function T({ style, ...props }: ComponentProps<typeof Text>) {
  return (
    <Text
      hyphenationCallback={noHyphenation}
      style={{ fontSize: BASE_FONT_SIZE, lineHeight: LINE_HEIGHT, ...(style as object) }}
      {...props}
    />
  );
}

export default function GuaranteePdfDocument({
  logoDataUri,
  signatureDataUri,
  certificate,
  fontFamily = "Helvetica",
}: GuaranteePdfDocumentProps) {
  const { company } = certificate;
  const bold = { fontFamily, fontWeight: "bold" } as const;

  return (
    <Document
      title={`Certificate of Guarantee ${certificate.guaranteeNumber}`}
      author={company.name}
    >
      <Page size="A4" style={{ ...styles.page, fontFamily }}>
        <View fixed style={styles.border} />

        {/* HEADER */}
        <View style={styles.header}>
          <View style={styles.headerLogoCell}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            {logoDataUri ? <Image src={logoDataUri} style={styles.logo} /> : null}
          </View>

          <View style={styles.headerText}>
            <T style={{ ...styles.companyName, ...bold }}>{company.name}</T>
            <T style={styles.contactLine}>
              {`Tel ${company.phone}   |   ${company.email}   |   ${company.website}`}
            </T>
          </View>
        </View>

        <View style={styles.orangeRule} />

        <View style={styles.titleBand}>
          <T style={{ ...styles.titleText, ...bold }}>CERTIFICATE OF GUARANTEE</T>
        </View>

        <T style={{ ...styles.subtitle, ...bold }}>{certificate.subtitle}</T>

        {/* DETAILS */}
        <View style={styles.table}>
          {certificate.rows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.tableRow} wrap={false}>
              {row.flatMap((item, itemIndex) => [
                <View
                  key={`l${itemIndex}`}
                  style={{
                    ...styles.cell,
                    ...styles.labelCell,
                    width: COLUMN_WIDTHS[itemIndex * 2],
                  }}
                >
                  <T style={{ ...styles.labelText, ...bold }}>{item.label}</T>
                </View>,
                <View
                  key={`v${itemIndex}`}
                  style={{ ...styles.cell, width: COLUMN_WIDTHS[itemIndex * 2 + 1] }}
                >
                  <T
                    style={
                      item.strong
                        ? { ...bold, color: RED, fontSize: 10 }
                        : { fontFamily }
                    }
                  >
                    {item.value}
                  </T>
                </View>,
              ])}
            </View>
          ))}
        </View>

        <T style={styles.intro}>{certificate.intro}</T>

        {certificate.customerMessage ? (
          <T style={styles.customerMessage}>{certificate.customerMessage}</T>
        ) : null}

        {/* WORK COVERED */}
        {certificate.works.length > 0 ? (
          <Section title={CERTIFICATE_SECTION_TITLES.works} bold={bold}>
            {certificate.works.map((work, index) => (
              <View key={index} style={styles.listRow} wrap={false}>
                <T style={styles.listMarker}>{`${index + 1}.`}</T>
                <T style={styles.listBody}>
                  {work.lead ? <T style={bold}>{work.lead}</T> : null}
                  {work.text}
                </T>
              </View>
            ))}
          </Section>
        ) : null}

        {/* WHAT WE GUARANTEE */}
        <Section title={CERTIFICATE_SECTION_TITLES.guarantee} bold={bold}>
          {certificate.guarantees.map((text, index) => (
            <Bullet key={index}>{text}</Bullet>
          ))}
        </Section>

        {/* HOW TO CLAIM */}
        <Section title={CERTIFICATE_SECTION_TITLES.claim} bold={bold}>
          <Bullet>{certificate.claim.text}</Bullet>
          <Bullet>
            {certificate.claim.insurerLead}
            <T style={bold}>{certificate.claim.insurer}</T>
          </Bullet>
        </Section>

        {/* NOT COVERED */}
        <Section title={CERTIFICATE_SECTION_TITLES.notCovered} bold={bold}>
          <T style={{ marginBottom: 1 }}>{certificate.notCoveredIntro}</T>
          {certificate.notCovered.map((text, index) => (
            <Bullet key={index}>{text}</Bullet>
          ))}
        </Section>

        {/* AFTERCARE */}
        <Section title={CERTIFICATE_SECTION_TITLES.aftercare} bold={bold}>
          {certificate.aftercare.map((text, index) => (
            <Bullet key={index}>{text}</Bullet>
          ))}
        </Section>

        {/* LEGAL RIGHTS */}
        <Section title={CERTIFICATE_SECTION_TITLES.legal} bold={bold}>
          <T>{certificate.legalRights}</T>
        </Section>

        {/* SIGNATURES */}
        <View style={styles.signatures} wrap={false}>
          <View style={styles.signatureColumn}>
            <T style={styles.signatureHeading}>
              {`Signed for and on behalf of ${company.name}`}
            </T>
            <T style={styles.signatureLine}> </T>
            <View style={styles.signatureLine}>
              <T>Signature: ______________________________</T>
              {signatureDataUri ? (
                // eslint-disable-next-line jsx-a11y/alt-text
                <Image src={signatureDataUri} style={styles.signatureImage} />
              ) : null}
            </View>
            <T style={styles.signatureLine}>{`Name: ${company.signatoryName}`}</T>
            <T style={styles.signatureLine}>{`Position: ${company.signatoryPosition}`}</T>
            <T style={styles.signatureLine}>{`Date: ${certificate.signedDate}`}</T>
          </View>

          <View style={styles.signatureColumn}>
            <T style={styles.signatureHeading}>Customer</T>
            <T style={styles.signatureLine}> </T>
            <T style={styles.signatureLine}> </T>
            <T style={styles.signatureLine}>Signature: ______________________________</T>
            <T style={styles.signatureLine}>{`Name: ${certificate.customerName}`}</T>
            <T style={styles.signatureLine}> </T>
            <T style={styles.signatureLine}>Date: ________________________</T>
          </View>
        </View>

        <T fixed style={styles.footer}>
          {certificate.footer}
        </T>
      </Page>
    </Document>
  );
}

function Section({
  title,
  bold,
  children,
}: {
  title: string;
  bold: { fontFamily: string; fontWeight: "bold" };
  children: ReactNode;
}) {
  return (
    <View>
      <T style={{ ...styles.heading, ...bold }} minPresenceAhead={30}>
        {title.toUpperCase()}
      </T>
      {children}
    </View>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return (
    <View style={styles.listRow} wrap={false}>
      <T style={styles.listMarker}>•</T>
      <T style={styles.listBody}>{children}</T>
    </View>
  );
}
