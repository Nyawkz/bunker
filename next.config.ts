import type { NextConfig } from "next";

const isGitHubPages = process.env.GITHUB_PAGES === "true";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "/bunker";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  output: isGitHubPages ? "export" : undefined,
  trailingSlash: isGitHubPages,
  basePath: isGitHubPages ? basePath : undefined,
  images: { unoptimized: true },
};

export default nextConfig;
