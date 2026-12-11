import { rollMagicItem, MAGIC_ITEM_CATEGORIES } from "./rc-treasure.mjs";
import { findCompendiumItem, copyCompendiumItem } from "./compendium.mjs";
import { parseBonus, weaponProfile, armorBaseAc } from "./item-data.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

function esc(v){ return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

const WEAPON_KEYS = ["swords", "miscWeapons", "missiles"];

function detailText(result) {
  const details = result?.details ?? {};
  return [details.special, details.possibleTalent ? `Talent: ${details.possibleTalent}` : ""]
    .filter(Boolean).join(" | ");
}

function describeRoll(result) {
  const detail = detailText(result);
  return `${result?.name ?? ""} - ${result?.item ?? ""}${detail ? ` (${detail})` : ""}`;
}

/** Document data used when the compendium has no matching entry. */
function fallbackData(result) {
  const name = result?.item ?? "Magic item";
  const bonus = parseBonus(name);
  const detail = detailText(result);
  const description = `<p><strong>${esc(result?.name ?? "")}</strong>: ${esc(name)}</p>${detail ? `<p>${esc(detail)}</p>` : ""}`;
  const common = { source: "Rules Cyclopedia", notes: "Generated" };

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
    this._state.results = Array.from({length: count}, () => rollMagicItem({ category: this._state.category || undefined }));
    this._state.text = this._state.results.map((r,i)=>`${i+1}. ${describeRoll(r)}`).join("\n");
    this.render({ force: true });
  }

  static async #post(){
    if (!this._state.results.length) await this.constructor.#generate.call(this);
    const content = `<div class="becmi-gen-card"><h3>${esc(game.i18n.localize("BECMI_IG.title"))}</h3>${this._state.results.map(r=>`<p><strong>${esc(r?.name||"")}</strong>: ${esc(r?.item||"")}${detailText(r)?` <em>(${esc(detailText(r))})</em>`:""}</p>`).join("")}</div>`;
    await ChatMessage.create({ content, speaker: ChatMessage.getSpeaker() });
  }

  static async #create(){
    if (!this._state.results.length) await this.constructor.#generate.call(this);
    const created = [];
    const fallback = [];
    for (const result of this._state.results) {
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
      ui.notifications.info(game.i18n.format("BECMI_IG.created", { name: created.map(d=>d.name).join(", ") }));
    }
    if (fallback.length) {
      ui.notifications.warn(game.i18n.format("BECMI_IG.noMechanics", { names: fallback.join(", ") }));
    }
  }
}

export function registerItemGenerator() {
  game.becmiGenerators ??= {};
  game.becmiGenerators.item = { open: () => new BecmiItemGeneratorApp().render({ force: true }), roll: rollMagicItem };
}
