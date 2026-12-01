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
}));
