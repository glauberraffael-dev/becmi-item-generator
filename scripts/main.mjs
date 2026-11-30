import { registerItemGenerator } from "./generator.mjs";

Hooks.once("init", () => {
  registerItemGenerator();
  console.log("BECMI Item Generator | init");
});

Hooks.once("ready", () => {
  game.becmiGenerators?.item && console.log("BECMI Item Generator | ready");
});
