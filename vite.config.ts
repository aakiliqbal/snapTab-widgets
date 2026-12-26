import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  base: "/snapTab-widgets/",
  plugins: [react()],
  build: {
    outDir: "dist",
    rollupOptions: {
      input: {
        dateTime: resolve(__dirname, "widgets/date-time/index.html"),
        weather: resolve(__dirname, "widgets/weather/index.html"),
        rss: resolve(__dirname, "widgets/rss/index.html"),
        pomodoro: resolve(__dirname, "widgets/pomodoro/index.html"),
        devPulse: resolve(__dirname, "widgets/dev-pulse/index.html")
      }
    }
  }
});
