import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

// Three pages from one codebase:
//   index.html       resident app (also the Android APK)
//   staff.html       /staff       officers + department admins
//   superadmin.html  /superadmin  Namma Ooru super admin
export default defineConfig({
  plugins: [react()],
  base: "./",
  server: { port: 5173 },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        staff: resolve(__dirname, "staff.html"),
        superadmin: resolve(__dirname, "superadmin.html"),
      },
    },
  },
});
