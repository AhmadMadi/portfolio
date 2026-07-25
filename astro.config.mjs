import { defineConfig } from "astro/config";
import tailwind from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  // The deployed origin — drives sitemap, canonical URLs, and og:url.
  // Swap for the custom domain when there is one.
  site: "https://portfolio-sooty-three-54.vercel.app",
  integrations: [sitemap()],
  vite: {
    plugins: [tailwind()],
  },
});
