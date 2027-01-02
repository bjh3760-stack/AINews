import vinext from "vinext";
import { defineConfig } from "vite";
import { publicBriefingProjectionPlugin } from "./lib/public-briefing-projection.mjs";

export default defineConfig(() => {
  if (process.env.GITHUB_PAGES === "true") {
    return {
      base: "/AINews/",
      define: { __GITHUB_PAGES__: "true" },
      plugins: [publicBriefingProjectionPlugin(), vinext()],
    };
  }

  return {
    define: { __GITHUB_PAGES__: "false" },
    plugins: [publicBriefingProjectionPlugin(), vinext()],
  };
});
