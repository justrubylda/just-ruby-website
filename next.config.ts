import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // desenhar páginas de PDF como imagem para ler o QR das faturas (módulo nativo)
  serverExternalPackages: ["@napi-rs/canvas"],
  experimental: {
    // ficheiros do Excel/Airbnb/Booking carregados na área de gestão
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
