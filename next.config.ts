import type { NextConfig } from "next";

// Ficheiros do OCR (tesseract.js) que o Next não segue sozinho — ver outputFileTracingIncludes.
const FICHEIROS_OCR = [
  "./node_modules/tesseract.js/src/**/*",
  "./node_modules/tesseract.js/package.json",
  "./node_modules/tesseract.js-core/**/*",
  "./node_modules/wasm-feature-detect/**/*",
  "./node_modules/bmp-js/**/*",
  "./node_modules/is-url/**/*",
  "./node_modules/zlibjs/**/*",
  "./node_modules/regenerator-runtime/**/*",
  "./node_modules/node-fetch/**/*",
  "./node_modules/whatwg-url/**/*",
  "./node_modules/tr46/**/*",
  "./node_modules/webidl-conversions/**/*",
];

const nextConfig: NextConfig = {
  // desenhar páginas de PDF como imagem para ler o QR das faturas (módulo nativo)
  serverExternalPackages: ["@napi-rs/canvas", "tesseract.js"],
  // O OCR (tesseract.js) corre numa "worker thread" que carrega os seus próprios ficheiros (o
  // script do worker e o motor em WebAssembly). O Next não os segue sozinho: sem isto, na Vercel
  // só ia o primeiro ficheiro do worker, o OCR rebentava ao arrancar e levava consigo a criação
  // da despesa (as faturas digitalizadas ficavam "sem despesa associada").
  outputFileTracingIncludes: {
    // a página da estadia também usa o OCR ("Digitalizar documento" do check-in online)
    "/estadia/**": FICHEIROS_OCR,
    "/gestao/**": FICHEIROS_OCR,
  },
  // Cabeçalhos de segurança em todas as páginas: o site não pode ser aberto dentro de outra
  // página (protege a gestão de cliques enganosos), o navegador não adivinha tipos de ficheiro,
  // só se usa https e não se passa o endereço completo a outros sites.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "Permissions-Policy", value: "geolocation=(), microphone=(), payment=(), usb=()" },
        ],
      },
    ];
  },
  experimental: {
    // ficheiros do Excel/Airbnb/Booking carregados na área de gestão
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
