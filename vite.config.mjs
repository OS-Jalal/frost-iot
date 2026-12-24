import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Static assets are referenced from components with an absolute path; make them work from any folder.
const relativeAssets = {
  name: "frost-relative-assets",
  enforce: "pre",
  transform: (code, id) =>
    /\/src\/\w+\.tsx$/.test(id) ? code.replaceAll('src="/', 'src="./') : null,
};

export default defineConfig({ base: "./", plugins: [relativeAssets, react()] });
