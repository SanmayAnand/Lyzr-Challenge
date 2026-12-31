import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg", "exceljs", "tesseract.js", "@napi-rs/canvas", "pdfjs-dist"],
  // These files are opened by path at run time, so they have to be shipped with the server.
  outputFileTracingIncludes: { "/**": ["./samples/files/**/*", "./samples/replies/**/*", "./samples/prepared.json", "./results/*.json",
    // Text recognition for scans: its language data, its worker, and what draws the page.
    "./node_modules/@tesseract.js-data/eng/4.0.0_best_int/*", "./node_modules/tesseract.js/src/**/*", "./node_modules/tesseract.js/package.json",
    "./node_modules/tesseract.js-core/index.js", "./node_modules/tesseract.js-core/package.json", 
    // On a server the library always loads the full engine, in the fastest form the processor supports.
    ...["", "-simd", "-relaxedsimd"].flatMap((kind) => [`./node_modules/tesseract.js-core/tesseract-core${kind}.js`, `./node_modules/tesseract.js-core/tesseract-core${kind}.wasm`]),
    ...["bmp-js", "is-url", "node-fetch", "whatwg-url", "tr46", "webidl-conversions", "regenerator-runtime", "wasm-feature-detect", "zlibjs"].map((m) => `./node_modules/${m}/**/*`),
    "./node_modules/pdfjs-dist/legacy/build/pdf.mjs", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", "./node_modules/pdfjs-dist/wasm/*", "./node_modules/pdfjs-dist/package.json",
    "./node_modules/@napi-rs/canvas*/**/*",
  ] },
  experimental: { serverActions: { bodySizeLimit: "4.4mb" } },
};
export default config;
