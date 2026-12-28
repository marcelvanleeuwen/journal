import { execSync } from "node:child_process";
import type { NextConfig } from "next";

// Flux Orbit builds the app separately on every node. All nodes must share the
// same build ID, so we use the Git commit hash that was checked out.
function gitCommit(): string | null {
  try {
    return execSync("git rev-parse HEAD").toString().trim();
  } catch {
    return null;
  }
}

const nextConfig: NextConfig = {
  generateBuildId: async () => gitCommit(),
  poweredByHeader: false,
  experimental: {
    // Room for the import of a backup file (at most 4 MB, see MAX_BACKUP_BYTES).
    serverActions: { bodySizeLimit: "5mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
