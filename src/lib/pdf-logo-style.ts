/*
 * Logo size/fit shared by the quote, invoice and contract PDFs:
 * the wide Comfortaa logo (1200x334) at 180x50, no crop.
 */
export const PDF_LOGO_STYLE = {
  width: 180,
  height: 50,
  flexShrink: 0,
  objectFit: "contain",
} as const;
