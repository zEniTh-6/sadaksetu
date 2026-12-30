import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  transpilePackages: ["@sadaksetu/tokens"],
  // The shared tokens are outside this folder.
  turbopack: { root: path.join(__dirname, "..") },
};

export default nextConfig;
