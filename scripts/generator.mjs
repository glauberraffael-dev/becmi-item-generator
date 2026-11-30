import { rollMagicItem, MAGIC_ITEM_CATEGORIES } from "./rc-treasure.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

function esc(v){ return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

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
    this._state.text = this._state.results.map((r,i)=>`${i+1}. [${r?.name}] ${r?.item}${r?.details?.special ? ` â€” ${r.details.special}` : ""}${r?.details?.possibleTalent ? ` (Talent: ${r.details.possibleTalent})` : ""}`).join("\n");
    this.render();
  }

  static async #post(){
    if (!this._state.results.length) await this.constructor.#generate.call(this);
    const content = `<div class="becmi-gen-card"><h3>${esc(game.i18n.localize("BECMI_IG.title"))}</h3>${this._state.results.map(r=>`<p><strong>${esc(r?.name||"")}</strong>: ${esc(r?.item||"")}${r?.details?.possibleTalent?` <em>(${esc(r.details.possibleTalent)})</em>`:""}</p>`).join("")}</div>`;
    await ChatMessage.create({ content, speaker: ChatMessage.getSpeaker() });
  }

  static async #create(){
    if (!this._state.results.length) await this.constructor.#generate.call(this);
    const created = [];
    for (const r of this._state.results) {
      if (!r) continue;
      const name = r.item;
      const type = ["swords","miscWeapons","missiles"].includes(r.key) ? "weapon" : (r.key === "armor" ? "armor" : (r.key === "potions" || r.key === "scrolls" || r.key === "wands" || r.key === "rings" || r.key === "miscellaneous" ? "treasure" : "equipment"));
      const data = {
        name,
        type,
        system: {
          description: `<p>${esc(r.name)}: ${esc(r.item)}</p>${r.details?.possibleTalent ? `<p>Talent: ${esc(r.details.possibleTalent)}</p>` : ""}`,
          source: "Rules Cyclopedia",
          notes: "Generated"
        }
      };
      if (type === "treasure") { data.system.treasureType = r.name; data.system.value = 0; }
      if (type === "weapon") { data.system.damage = "1d6"; data.system.cost = ""; data.system.weight = 0; }
      if (type === "armor") { data.system.ac = 0; data.system.cost = ""; data.system.weight = 0; }
      const doc = await Item.create(data);
      if (doc) created.push(doc);
    }
    ui.notifications.info(game.i18n.format("BECMI_IG.created", { name: created.map(d=>d.name).join(", ") || "â€”" }));
  }
}

export function registerItemGenerator() {
  game.becmiGenerators ??= {};
  game.becmiGenerators.item = { open: () => new BecmiItemGeneratorApp().render(true), roll: rollMagicItem };
}

