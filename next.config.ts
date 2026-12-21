import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The bundled test clips are read from disk by the streaming route.
  outputFileTracingIncludes: { "/api/stream": ["./media/**"] },
  /* config options here */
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
