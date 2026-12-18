import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Email clients load the paper's fonts from a separate origin.
  async headers() {
    return [{
      source: "/email-fonts/:file.woff2",
      headers: [{ key: "Access-Control-Allow-Origin", value: "*" }],
    }];
  },
  // The site rebuilds every weekday, so the build date is the paper's date.
  env: {
    BUILD_DATE: new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }),
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      // Only rewrite the global Tailwind entry. Rewriting *.module.css as
      // plain CSS drops the class names imported by the archive and reader.
      "globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
