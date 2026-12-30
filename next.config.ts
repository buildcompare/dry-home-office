import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    "glorious-acorn-p7p9gg45j76437wrp-3000.app.github.dev",
  ],

  // Mail libraries use Node sockets/streams; keep them out of the bundle.
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer"],

  /*
   * The guarantee certificate PDF reads its Carlito fonts and logo from
   * public/ at runtime. Include them in the serverless function bundle so
   * they are present on Vercel (otherwise the PDF falls back to Helvetica
   * and the shared logo).
   */
  outputFileTracingIncludes: {
    "/guarantees/*/pdf": [
      "./public/fonts/Carlito-*.ttf",
      "./public/dryhome-comfortaa-stacked-light.png",
      "./public/signature-james-telford.png",
    ],
    "/guarantees/*/send": [
      "./public/fonts/Carlito-*.ttf",
      "./public/dryhome-comfortaa-stacked-light.png",
      "./public/signature-james-telford.png",
    ],
  },

  experimental: {
    serverActions: {
      // Email attachments (Vercel caps request bodies at about 4.5 MB).
      bodySizeLimit: "4mb",
      allowedOrigins: [
        "glorious-acorn-p7p9gg45j76437wrp-3000.app.github.dev",
        "localhost:3000",
      ],
    },
  },
};

export default nextConfig;