import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // Sube solo: es el número de publicación que lleva GitHub.
  define: { __VERSION__: JSON.stringify(process.env.GITHUB_RUN_NUMBER ?? "de prueba") },
  build: {
    rolldownOptions: {
      output: {
        // Las librerías casi no cambian: aparte, cada actualización descarga solo la app.
        codeSplitting: {
          groups: [
            { name: "firebase", test: /node_modules[\\/]@?firebase/ },
            { name: "react", test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg", "apple-touch-icon.png", "logo.webp", "logo-claro.webp", "fondo.webp"],
      manifest: {
        name: "Rumbo",
        short_name: "Rumbo",
        description: "Organizá viajes en grupo: plan, gastos y equipaje.",
        lang: "es",
        display: "standalone",
        start_url: "/",
        background_color: "#0f2e4a",
        theme_color: "#0f2e4a",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}", "jeep.webp"],
        // Firebase usa /__/ para el login con Google: el service worker no debe interceptarlo.
        navigateFallbackDenylist: [/^\/__/],
      },
    }),
  ],
});
