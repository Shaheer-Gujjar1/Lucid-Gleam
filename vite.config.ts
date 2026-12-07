import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import basicSsl from "@vitejs/plugin-basic-ssl";
import path from "path";
import { componentTagger } from "lovable-tagger";

function browserFile404Plugin(): Plugin {
  const rewriteIfBrowser = (req: { url?: string; headers: Record<string, string | string[] | undefined> }) => {
    const accept = String(req.headers.accept ?? "");
    const urlPath = (req.url ?? "").split("?")[0];
    if (
      accept.includes("text/html") &&
      /^\/(robots\.txt|sitemap\.xml|site\.webmanifest|.*\.(txt|xml|env|json|log|bak|sql))$/i.test(urlPath)
    ) {
      req.url = "/index.html";
    }
  };
  return {
    name: "browser-file-404-spa-fallback",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        rewriteIfBrowser(req);
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, _res, next) => {
        rewriteIfBrowser(req);
        next();
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  // TEMP_DEV_HTTPS: Remove basicSsl() before production
  plugins: [
    browserFile404Plugin(),
    react(),
    mode === "development" && basicSsl(),
    mode === "development" && componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  esbuild: mode === "production" ? { drop: ["console", "debugger"] } : undefined,
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("firebase") || id.includes("@firebase")) return "vendor-firebase";
          if (id.includes("recharts") || id.includes("d3-") || id.includes("victory-vendor")) return "vendor-charts";
          if (id.includes("html5-qrcode")) return "vendor-scanner";
          if (id.includes("@radix-ui")) return "vendor-radix";
          if (id.includes("lucide-react")) return "vendor-icons";
          if (id.includes("date-fns")) return "vendor-date";
        },
      },
    },
  },
}));
