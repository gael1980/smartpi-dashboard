/** Test the real HA card registration and global tokens without a running HA server. */
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { HA_FRONTEND_REVISION } from "../scripts/frontend-revision.mjs";

export async function hostFixture(checkout) {
  const head = execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  if (head !== HA_FRONTEND_REVISION) throw Error("Unexpected Home Assistant frontend revision");
  const result = await build({
    bundle: true,
    write: false,
    platform: "browser",
    stdin: {
      resolveDir: resolve(checkout),
      contents: `
        import "./src/components/ha-card";
        import {typographyStyles} from "./src/resources/theme/typography.globals";
        import {mainStyles} from "./src/resources/theme/main.globals";
        import {coreStyles} from "./src/resources/theme/core.globals";
        import {colorStyles} from "./src/resources/theme/color/color.globals";
        window.addEventListener("DOMContentLoaded",()=>{
          const style = document.createElement("style");
          style.textContent=[typographyStyles,mainStyles,coreStyles,colorStyles].map(x=>x.cssText).join("\\n");
          document.head.prepend(style);
        });
      `,
    },
  });
  return result.outputFiles[0].text;
}
