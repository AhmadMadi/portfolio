import { defineConfig } from "astro/config";
import tailwind from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  // Swap for the custom domain when there is one.
  site: "https://www.ahmadmadi.dev",
  integrations: [sitemap()],
  vite: {
    plugins: [tailwind()],
  },
});
