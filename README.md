# becmi-item-generator

Random magic item generator for the BECMI (Rules Cyclopedia) system on Foundry VTT.

## Install

Manifest URL:

`https://raw.githubusercontent.com/glauberraffael-dev/becmi-item-generator/main/module.json`

Requires the **BECMI** system (`becmi`) 0.1.54 or newer.

## Use

1. Enable the module under **Manage Modules**.
2. Open the **BECMI Generators** group in the scene controls and press **BECMI Item Generator**.
3. Pick a category (or leave **Any**), choose how many items, press **Generate**, then **Post to Chat** or **Create Item**.

Created items are copied from the BECMI compendium, so they keep real mechanics: weapon damage, attack/damage bonuses, armor AC, sizes, and talents. When the compendium has no matching document the item is created with the closest Rules Cyclopedia values and a warning names it.

### Spell scrolls

A generic **Scroll of Spell (see Spell Scrolls)** result is filled with a real spell from the BECMI Spell compendium: the name, level, range, duration, effect and description are written into the created scroll. Low-level spells are more likely, as on the RC tables.

### Chat cards

**Post to Chat** creates a card with a **Create Item** button. The roll is stored in the message, so any GM can create the documents later without re-rolling.

## Settings

- **Whisper chat cards to the GM** - keep generated items private.

## Update

Use **Add-on Modules > Update**, or reinstall from the manifest URL above.

## License

MIT
