import { rollMagicItem, MAGIC_ITEM_CATEGORIES } from "./rc-treasure.mjs";
import { findCompendiumItem, copyCompendiumItem, clearCompendiumCache } from "./compendium.mjs";
import { parseBonus, weaponProfile, armorBaseAc } from "./item-data.mjs";
import { resolveSpellScroll, spellScrollDescription, isSpellScroll, clearSpellCache } from "./spells.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MODULE_ID = "becmi-item-generator";

function esc(v){ return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
const localize = (key, data) => game.i18n.format(`BECMI_IG.${key}`, data);

const WEAPON_KEYS = ["swords", "miscWeapons", "missiles"];

function detailText(result) {
  const details = result?.details ?? {};
  return [details.special, details.possibleTalent ? `Talent: ${details.possibleTalent}` : "", details.spell ? `Spell: ${details.spell.name}` : ""]
    .filter(Boolean).join(" | ");
}

function describeRoll(result) {
  const detail = detailText(result);
  return `${result?.name ?? ""} - ${result?.item ?? ""}${detail ? ` (${detail})` : ""}`;
}

function whisperTargets(){
  return game.settings?.get?.(MODULE_ID, "whisperGm") ? ChatMessage.getWhisperRecipients("GM") : undefined;
}

/** Document data used when the compendium has no matching entry. */
export function fallbackData(result) {
  const name = result?.item ?? "Magic item";
  const bonus = parseBonus(name);
  const detail = detailText(result);
  const scrollText = isSpellScroll(result) ? spellScrollDescription(result) : "";
  const description = `<p><strong>${esc(result?.name ?? "")}</strong>: ${esc(name)}</p>${detail ? `<p>${esc(detail)}</p>` : ""}${scrollText}`;
  const common = { source: "Rules Cyclopedia", notes: "Generated" };

  if (isSpellScroll(result)) {
    return {
      name, type: "equipment",
      system: { ...common, description, treasureType: "Scrolls", quantity: 1, value: 0, cost: "", weight: 0 }
    };
  }
  if (result?.key === "armor") {
    const armorType = result?.details?.armor ?? "";
    return {
      name, type: "armor",
      system: { ...common, description, ac: armorBaseAc(armorType), acBonus: bonus, armorType, cost: "", weight: 0 }
    };
  }
  if (WEAPON_KEYS.includes(result?.key)) {
    const profile = weaponProfile(name);
    return {
      name, type: "weapon",
      system: {
        ...common, description, damage: profile.damage, damageBonus: 0, attackBonus: 0,
        magicBonus: bonus, hands: profile.hands, weaponType: profile.weaponType,
        range: profile.range, rate: profile.rate, cost: "", weight: 0
      }
    };
  }
  return {
    name, type: "treasure",
    system: { ...common, description, treasureType: result?.name ?? "", value: 0 }
  };
}

/**
 * Create the items for a list of rolls. Compedium documents are cloned when
 * possible; otherwise a sensible document is built from the RC data.
 * Accepts plain roll objects so the chat card and the panel share this code.
 */
export async function createItemsFromResults(results = []) {
  const created = [];
  const fallback = [];
  for (const result of results) {
    if (!result) continue;
    let doc = null;
    const hit = await findCompendiumItem(result);
    if (hit) doc = await copyCompendiumItem(hit);
    if (!doc) {
      doc = await Item.create(fallbackData(result));
      if (doc) fallback.push(doc.name);
    }
    if (doc) created.push(doc);
  }
  if (created.length) {
    ui.notifications.info(localize("created", { name: created.map(d => d.name).join(", ") }));
  }
  if (fallback.length) {
    ui.notifications.warn(localize("noMechanics", { names: fallback.join(", ") }));
  }
  return created;
}

export async function handleItemChatAction(action, payload = {}) {
  if (action !== "create") return;
  await createItemsFromResults(payload.results ?? []);
}

class BecmiItemGeneratorApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "becmi-item-generator",
    classes: ["becmi-gen-app"],
    window: { title: "BECMI_IG.title", resizable: true },
    position: { width: 560, height: "auto" },
    actions: { generate: BecmiItemGeneratorApp.#generate, post: BecmiItemGeneratorApp.#post, create: BecmiItemGeneratorApp.#create }
  };
  static PARTS = { main: { template: "modules/becmi-item-generator/templates/generator.hbs" } };

  constructor(options={}){
    super(options);
    this._state = { category: "", count: 1, results: [], text: "" };
  }

  async _prepareContext(){
    return {
      ...this._state,
      categories: [{key:"", label: game.i18n.localize("BECMI_IG.any")}, ...MAGIC_ITEM_CATEGORIES.map(c=>({key:c.key, label:c.name, selected:c.key===this._state.category}))]
    };
  }

  _onRender(context, options){
    super._onRender(context, options);
    for (const el of this.element.querySelectorAll("[name]")) {
      el.addEventListener("change", () => {
        if (el.name === "category") this._state.category = el.value;
        if (el.name === "count") this._state.count = Math.max(1, Math.min(20, Number(el.value)||1));
      });
    }
  }

  static async #generate(){
    const count = Math.max(1, Math.min(20, Number(this._state.count)||1));
    const results = Array.from({length: count}, () => rollMagicItem({ category: this._state.category || undefined }));
    for (const result of results) await resolveSpellScroll(result);
    this._state.results = results;
    this._state.text = results.map((r,i)=>`${i+1}. ${describeRoll(r)}`).join("\n");
    this.render({ force: true });
  }

  static async #post(){
    if (!this._state.results.length) await this.constructor.#generate.call(this);
    const results = this._state.results ?? [];
    const rows = results.map(r=>`<p><strong>${esc(r?.name||"")}</strong>: ${esc(r?.item||"")}${detailText(r)?` <em>(${esc(detailText(r))})</em>`:""}</p>`).join("");
    const button = results.length ? `<p class="becmi-gen-chat-actions"><button type="button" data-becmi-kind="item" data-becmi-action="create">${esc(localize("createItem"))}</button></p>` : "";
    const content = `<div class="becmi-gen-card"><h3>${esc(game.i18n.localize("BECMI_IG.title"))}</h3>${rows}${button}</div>`;
    await ChatMessage.create({
      content,
      speaker: ChatMessage.getSpeaker(),
      whisper: whisperTargets(),
      flags: { becmiGenerators: { kind: "item", payload: { results } } }
    });
  }

  static async #create(){
    if (!this._state.results.length) await this.constructor.#generate.call(this);
    const created = await createItemsFromResults(this._state.results);
    if (created.length) {
      this._state.text += `\n${localize("created", { name: created.map(d => d.name).join(", ") })}`;
      this.render({ force: true });
    }
  }
}

export function registerItemGenerator() {
  game.becmiGenerators ??= {};
  game.becmiGenerators.item = {
    open: (options = {}) => {
      const app = new BecmiItemGeneratorApp();
      if (options?.category) app._state.category = String(options.category);
      if (options?.count) app._state.count = Math.max(1, Math.min(20, Number(options.count) || 1));
      return app.render({ force: true });
    },
    roll: rollMagicItem,
    create: createItemsFromResults,
    handleChatAction: handleItemChatAction
  };
}

export function registerItemSettings() {
  game.settings.register(MODULE_ID, "whisperGm", {
    name: "BECMI_IG.settings.whisperGm", hint: "BECMI_IG.settings.whisperGmHint",
    scope: "world", config: true, type: Boolean, default: false
  });
  Hooks.once("ready", () => { clearCompendiumCache(); clearSpellCache(); });
}
