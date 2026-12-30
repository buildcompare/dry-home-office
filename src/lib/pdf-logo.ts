import path from "path";
import { readFile } from "fs/promises";

/*
 * Shared logo for every generated PDF (quote, invoice and contract,
 * and the guarantee certificate if its own logo cannot be read).
 *
 * PDFs have a white page, so they use the wide Comfortaa logo for
 * light backgrounds (public/dryhome-comfortaa-wide-light.png).
 */
let cachedLogo: Promise<string | null> | null = null;

export function loadPdfLogoDataUri(): Promise<string | null> {
  if (!cachedLogo) {
    cachedLogo = readLogo();
  }

  return cachedLogo;
}

async function readLogo(): Promise<string | null> {
  try {
    const logoBuffer = await readFile(
      path.join(process.cwd(), "public", "dryhome-comfortaa-wide-light.png")
    );

    return `data:image/png;base64,${logoBuffer.toString("base64")}`;
  } catch (error) {
    console.error("Unable to load PDF logo:", error);
    cachedLogo = null;

    return null;
  }
}
