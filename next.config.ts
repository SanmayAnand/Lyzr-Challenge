import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg", "exceljs"],
  // These files are opened by path at run time, so they have to be shipped with the server.
  outputFileTracingIncludes: { "/**": ["./samples/files/**/*", "./samples/replies/**/*", "./samples/prepared.json", "./results/*.json"] },
  experimental: { serverActions: { bodySizeLimit: "4.4mb" } },
};
export default config;
