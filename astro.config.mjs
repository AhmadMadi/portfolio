import { defineConfig } from "astro/config";
import tailwind from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";
import vercel from "@astrojs/vercel";

export default defineConfig({
  // Swap for the custom domain when there is one.
  site: "https://www.ahmadmadi.dev",
  // Pages stay static; only /api/twin (prerender = false) runs as a function.
  adapter: vercel(),
  integrations: [sitemap()],
  vite: {
    plugins: [tailwind()],
  },
});
