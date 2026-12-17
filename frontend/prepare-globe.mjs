import { cpSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
const base = "node_modules/.globe";
const path = base + "/node_modules/cesium/Build/Cesium";
if (!existsSync(path) && process.env.AZELIA_NO_GLOBE !== "1") {
  execSync(
    "npm install --prefix " +
      base +
      " --no-save --ignore-scripts --no-audit --no-fund cesium@1.130.0",
    { stdio: "inherit" },
  );
}
if (existsSync(path)) cpSync(path, "public/cesium", { recursive: true });
