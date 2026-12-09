import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {
    // Désactive l’explorateur de segments instable de Next 15 en développement.
    devtoolSegmentExplorer: false,
  },
};

export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    return {
      ...nextConfig,
      distDir: ".next-dev",
      typescript: { tsconfigPath: "tsconfig.dev.json" },
    };
  }

  return nextConfig;
}

