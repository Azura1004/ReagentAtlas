# Reagent Atlas — SS14 chemistry

A standalone, offline reference and recipe calculator for [Space Station 14](https://github.com/space-wizards/space-station-14). No framework, dependency installation, backend, or network connection is required to use the generated page.

Reagent Atlas is an unofficial, independent community tool. It is not affiliated with, endorsed by, or maintained by Space Wizards Federation. All chemistry calculations and recipes are intended solely for in-game use.

## Open

Double-click `index.html`, or open it from your browser's File menu. Keep the HTML, CSS, JavaScript and data files together.

## Refresh from the game repository

After updating your [SS14 source checkout](https://github.com/space-wizards/space-station-14), open a terminal in the Reagent Atlas project directory. The example below assumes the two project directories are siblings; substitute your own repository path if needed:

```powershell
python generate.py "../space-station-14"
node test.js
```

The exporter reads the repository without editing it. It creates data.js and copies the game's MIT license. It reads reagent prototypes (including inherited top-level fields), reaction prototypes, reagent localization, chemical dispenser inventory and inherited entity extraction, direct container and blood reference solutions, plant chemicals, condenser gas mappings. The source commit and date appear in the header. The parser is deliberately scoped to the formatting of the current SS14 prototypes; future YAML schema/format changes may require adjustments. It does not run the game's prototype engine. The acquisition index recognizes the runtime zombification blood replacement (variable collectible volume) as a source for Romerodone and Ambuzol. It also resolves inherited entity component mappings, grinds/juices, drainable/drawable containers, harvestable solutions, blood reference volumes, and grown-produce potency rules. It does not guarantee map availability, collectibility, or every runtime/scripted source. Prototype compositions and grown-produce yields are listed separately. Stacks are shown per unit.

The GitHub Actions data-refresh workflow runs on the first day of each month at 10:17 UTC. Manual runs remain available. Changed data is submitted as a review pull request.

## Current scope

- Search and filter the reagent library.
- Inspect colors, descriptions, metabolic effects, conditions, plant effects, reactions, usage and explicit extraction sources.
- Heated synthesis steps recommend a reagent for the 1u hot-beaker trick, with a calculated stock temperature and warnings for solo reactions such as oil turning into ash. Hydrogen and Carbon are eligible for the shortcut. Welding Fuel remains excluded. Before making or using Oil, cool the beaker with water and empty it. Hydrogen and Carbon can form Benzene at 310 K, and Oil can turn to Ash at 520 K. If no suitable alternative is available, use controlled heating instead. Heat 1u, fill the hot beaker from the ChemMaster buffer, then pour the hot portion into the other ingredients. Estimates assume the other inputs are at 293.15 K and use the game reagent heat capacities (default 1); this is not a full reaction or heat-loss simulation.
- Enter a target quantity to expand a reaction recursively into starting reagents and intermediate steps. Choose an alternative synthesis or acquisition route, including centrifuge/electrolysis breakdowns and gas condensation. Disable the dispenser to plan alternative methods.
- Catalysts are listed separately and not scaled as consumed reagents. Whole-batch reactions round upward. Extra products are listed.
- The planner favors ordinary routes and readily available inputs, including synthesizing ammonia rather than automatically condensing it when normal synthesis is practical, but is a stoichiometric planner, not a full chemical reaction simulator. It does not fully simulate competing reactions, dynamic heat transfer or runtime container behavior, reuse co-products automatically, or model every dynamic source. Mixed sources must be isolated before use when appropriate. External inputs are flagged. For a target with a valid ordinary synthesis route, Automatic can still show the recipe when a starting ingredient has no indexed source, instead of silently substituting the finished reagent.
- Quantities are game units; this is not real-world chemistry guidance.

## License and attribution

- Original Reagent Atlas application code is available under the [MIT License](LICENSE), copyright (c) 2026 Reagent Atlas contributors, to the extent copyright subsists in that original code.
- Game-derived data, prototype snippets and localized text originate from [Space Station 14](https://github.com/space-wizards/space-station-14), copyright (c) 2017–2026 Space Wizards Federation and its contributors. The original upstream [MIT license](SS14-LICENSE.txt) is retained; upstream material remains subject to its applicable terms and any exceptions.
- See [Third-party notices](THIRD-PARTY-NOTICES.md) for source links, the exported revision and the distinction between software and asset licensing.

The interface and calculator are independent of Sillychem.


## Readable reagent effects

The exporter preserves the original effect snippets and derives structured fields, including condition bounds, damage group membership and whether a reagent can affect dead patients. The interface shows inclusive in-game dose conditions and highlights dose-dependent damage separately from other conditional effects; absence of a displayed damage threshold does not imply safety. EvenHealthChange is a shared total distributed across existing damage types, not a full heal applied to every type. Equal shares are illustrative, subject to existing damage and rounding. Numbers describe a normal full metabolism cycle; actual cadence and scaling can vary by entity. Unknown effect and condition types retain their prototype fields.

## Item recipes and reagent requirements

Usages includes direct chemical reactions, microwave recipes with reagent ingredients, food assembly reagent conditions, and explicit construction graph minimum-solution conditions. Microwave cards display timing, reagent units, separate solid and stack ingredients, and the result's initial stack count from the entity prototype. Stack quantities are expressed as full stacks plus remaining units, using inherited stack capacity and entity overrides from SS14. Partial stacks display the exact unit requirement. Reagent requirements are not necessarily consumed; these are labeled separately. These entries are regenerated from the game checkout and are kept out of chemical synthesis calculations. Custom hard-coded runtime interactions are not exhaustively indexed.

## Where to find source items

Sources show a single Draw / Pour entry for a prefilled container, with acquisition evidence. The data exporter indexes vending machine stock (regular/contraband/emagged), explicit container fills, nested random loot tables, cargo orders, role starting gear, lathe results, plant harvests and seed sources, creature butcher/refine results, edible trash, anomaly spawning and mapped prototype references. The synthesis planner shows the same acquisition information.

Map references indicate a prototype appears in a map file, not an exact room or a guarantee that it spawns during a particular round. Randomized contents, locked stock, role equipment, and special-only entities are labeled. Routes without confirmed provenance are explicitly marked. Runtime-generated items, conditional events and unmodeled prototype types may still be missing; the graph is bounded to six hops and seventy routes per item.

## Saved plans

Open the planner from any reagent in the library, even if it has no synthesis or known source, to save it as a reference. Set the target to 0 (or leave the quantity blank) to save a reference-only plan without contributing to folder totals. You can assign a positive quantity later. From the synthesis planner, select the reagent, target amount, route, and whether to use the chemical dispenser. Choose **Save to folder**, select or create a named folder, optionally name the entry, then save. Use **Saved plans** in the navigation bar to open, rename, or delete folders and open or remove individual plans. Click a saved reagent name to open its library entry instead. Once you open a saved plan, **Update saved plan** writes changes to that entry; **Save to folder** also updates an existing entry for the same reagent in the selected folder, keeping its position and ID. Leaving the optional name blank preserves a custom name. Saving to a different folder creates a separate entry if that reagent is not already there. Older duplicate entries are not automatically deleted. Below the selected folder, the combined summary adds the starting reagents and rounded output of each saved plan. Total made shows gross output across every reaction for saved target reagents only, including additional amounts produced as intermediates. Unsaved intermediate-only reagents and by-products are excluded from Total made. When opening a saved synthesis plan with additional production needed elsewhere in its folder, a folder-total suggestion opens a separate calculation for the combined quantity without changing the saved target. Use the combined stock for other recipes rather than remaking those intermediates. Directly obtained reagents and intermediate synthesis outputs are also listed separately. Reusable catalysts are acquired or synthesized only as needed to reach the maximum required amount across the selected folder; any consumed quantities are still counted separately. Other surplus and by-products are not reused.

Saved plans are stored in the browser's local storage (not in the generated game data or the SS14 checkout). Export a JSON backup to retain or move plans across browsers or file locations; Import backup merges folders and avoids duplicate identical plans. If browser storage is unavailable, the app warns you and the plans remain in memory until you export them. A plan preserves its target, quantity, route and dispenser setting, not a frozen set of game numbers. It recalculates against the current source revision. Direct source routes are identified by source metadata rather than position in the list. If a selected route disappears, the app warns before displaying the automatic alternative.

Folders and plans within folders can be reordered by dragging their dotted handles and dropping above or below another entry of the same kind. Both displayed orders are saved in browser storage and included in backup exports. Keyboard users can focus a handle and press Up or Down. When opening a plan from a folder, the **Back to [folder]** button and browser Back return to that folder and highlight the last opened plan until you click or start reordering; Previous and Next follow the saved order. A directly opened saved-plan URL can be restored after reload if the corresponding plan exists in local storage.

## Medication labels

Open **Labels** for a searchable medicine list, or use **Medication label** directly in any synthesis planner (including saved plans). Copy the generated text and paste it into the in-game hand labeler or ChemMaster. Both accept at most 50 characters in the current game source. Overlong custom text must be shortened before copying. Each preview is editable; manual edits automatically save a per-reagent custom label in browser local storage. The same text appears in the Labels list and all synthesis planners, including saved plans. Format changes and Reset defaults affect the generated labels only; use Restore generated label on a custom label to remove its individual override. Custom labels are static text and do not automatically recalculate after game data changes. Overlong drafts can be saved, but cannot be copied until shortened. The default reference dose is 5u, independent of the total batch volume. Customizable fields include name, damage/purpose, theoretical healing, damage-overdose threshold, conditions/warnings, sorting prefix, capitalization and separator.

Medication labels derive numbers from the exported effect fields, not from the older spreadsheet. Pill Planner presets follow the Pill Med worksheet effect labels, as reference estimates that may differ from current game prototypes. Create a custom pill or edit/delete any preset from the Pill Planner. Recipes are saved locally in the browser, accept positive reagent quantities to two decimal places and require a whole-unit ChemMaster dosage of 1–20u. Custom or edited recipes suggest effect labels using the current exported prototype data. The Pill Planner lists the total quantity of every ingredient across all planned batches, including excess needed for whole-unit transfers. Theoretical healing and simultaneous-dose OD counts do not model interactions, timing, or patient-specific effects. Group healing marked "tot" is a distributed group total; "ea" means each named damage type or group. OD? means no direct damage overdose threshold was detected, not that overdose is impossible. Other conditions, non-damage side effects, digestion-only effects, changing metabolism and self-reactions can affect results. Complex or variable healing is flagged rather than summed across potentially incompatible conditions. Notes identify Razorium-producing combinations from the reaction data. The label is a compact reference, not a replacement for the complete metabolism view.

## Open in another browser tab

Reagent names, library sections, planner links, acquisition routes, saved folders and saved plans are ordinary browser links. Right-click and choose Open link in new tab, middle-click, or Ctrl/Cmd-click. Deep links retain the intended section, or the planner's target amount, chosen production route and dispenser setting; saved-plan links refer to a locally stored plan. Existing plain reagent links still work. Browser local storage is shared for tabs using the same origin; independent simultaneous edits may conflict.

## Whole-unit synthesis and container batches

The lab exporter reads the dispenser and ChemMaster amount enums and inherited large-beaker/jug capacities. The practical planner increases each reaction's factor only to a whole-unit-compatible ratio, rather than rounding individual ingredients independently. Excess product is shown separately; a target that cannot be produced exactly is rounded up and its actual output is displayed. Nearby whole-ratio targets and practical batch counts are suggested. The per-step breakdown groups repeated mixes based on the selected mixing vessel, using the maximum of reactant volume and product volume plus retained catalysts. It minimizes batches, splits them equally when possible and prefers single-button transfers for uneven splits. Catalysts can be reused between batches. For mixed acquisition sources, actual extracted fractions may still require separation and the ChemMaster All button. The game hotplate's component requirement is checked for the listed containers; jug-sized mixes may require a compatible heating setup or smaller heated batches. Complex equipment-specific limits, competing reactions, heat and intermediate reuse are not simulated.

## Competing reactions and mixing order

Recipe cards and synthesis steps flag potential competing reactions whose required reagents are contained in the intended ingredients and/or products, under compatible mixing categories. The detector distinguishes a precursor reacting before all ingredients are added from a newly formed product reacting with leftover ingredients. It checks temperature ranges, the engine's priority order (higher priority, fewer products, then prototype ID), and quantized thresholds for each listed batch. Where the overlap supports a last-ingredient strategy, the planner shows which reagent to prepare separately and transfer all at once, with the exact amount per batch. Complete each batch in an empty container and do not add further reagents to already finished product. A single-transfer order is not a guarantee when a competing recipe takes precedence or can consume a retained catalyst or product.

This is a conservative overlap detector, not a reaction simulator: it does not model arbitrary contamination, multi-stage side-reaction cascades, thermal energy, actual dispenser operation, or extension/event-specific behavior. Warnings are generated from the currently exported game data, not a manually maintained warning list.

## Chemistry profiles

WizDen is the default. The profile selector remembers the choice on this browser. URLs carry the profile in the query string. Older hash-only bookmarks and untagged save exports belong to WizDen. Saved folders, pills, labels and preferences use separate storage per profile.

### Refreshing RMC14

From the Atlas directory, with Python 3 and Node installed, run the following commands with a fresh checkout or reuse a clean checkout at the desired revision.

```sh
git clone --depth 1 --branch master --filter=blob:none --sparse https://github.com/RMC-14/RMC-14.git ../RMC-14
git -C ../RMC-14 sparse-checkout set Resources/Prototypes Resources/Locale/en-US Content.Shared/_RMC14/Chemistry
python generate_rmc.py ../RMC-14
node test-rmc.js
node test.js
```

The generated metadata records the checkout branch, commit and date. Source links pin that commit. The public publish workflow permits manual dispatch, so this snapshot cannot establish the live server revision. The existing first-of-month refresh includes both profiles in one review PR.

The importer shares the prototype parser with WizDen. RMCReagentSystem and ChemicalReactionSystem enumerate the full registries, while CMPrototypeExtensions also supports filtered listings. Atlas resolves shared parents, starts with RMC definitions, flagged reagents, recipe references, dispenser stock and entity solutions, then follows reachable shared reactions. Shared source and equipment routes are excluded where RMC equipment is unverified. This static approximation cannot establish per-map availability. Sources cover explicit grinders and selected bottles, tanks and beakers. Item crafting, runtime research, special dispenser networks, energy costs and map inventories are outside this index.

RMC14 uses its own recipe coefficients, effect levels, overdose thresholds, fixed-point rates and pill prototypes. Batches use one standard bottle and the ChemMaster buffer. Patient modifiers, conditional boosts, exact absorption, temperature transfer and automatic reuse of returned products are outside the calculation. Review the linked prototypes and effect code when these matter. WizDen-specific presets, equipment and shortcut advice elsewhere in this document apply only to WizDen.
