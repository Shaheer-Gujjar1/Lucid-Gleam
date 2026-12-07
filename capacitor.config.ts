import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.lumenlab.markme",
  appName: "Mark Me",
  webDir: "dist",
  server: {
    url: "https://m-arkme.netlify.app",
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
