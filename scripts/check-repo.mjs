import { access, readFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const failures = [];
const assert = (condition, message) => { if (!condition) failures.push(message); };

const data = JSON.parse(await readFile(resolve(root, "site/recipes.json"), "utf8"));
assert(data.recipes.length === 20, `Expected 20 site recipes, found ${data.recipes.length}`);
assert(new Set(data.recipes.map((item) => item.id)).size === data.recipes.length, "Recipe IDs are not unique");
assert(new Set(data.recipes.map((item) => item.title.toLowerCase())).size === data.recipes.length, "Recipe titles are not unique");
for (const recipe of data.recipes) {
  assert(recipe.title && recipe.category, `Recipe is missing title/category: ${recipe.id || "unknown"}`);
  assert(recipe.description === "", `${recipe.title} should not have a description`);
  assert(recipe.category === "recipes", `${recipe.title} has an unexpected type category`);
  assert(recipe.tracks === 3, `${recipe.title} must have exactly three active tracks`);
  assert(recipe.steps.length >= 4 && recipe.steps.length <= 7, `${recipe.title} must have four to seven beginner steps`);
  const text = recipe.steps.join(" ");
  assert(!Object.hasOwn(recipe, "minVersion"), `${recipe.title} exposes firmware version metadata`);
  for (const required of ["New song", "ROOT", "SCALE", "MODE", "ROLL", "PIECE", "END STOP", "PLAY"]) {
    assert(text.includes(required), `${recipe.title} is missing required beginner detail: ${required}`);
  }
  assert(text.includes("PRESETS") || text.includes("load T1"), `${recipe.title} must specify how sounds are selected`);
  assert(text.includes("T1 main") && text.includes("T2 bass") && text.includes("T4 drums"), `${recipe.title} must have a main, bass, and drum track`);
  assert(text.includes("T3 empty") && text.includes("ENTRIES 0"), `${recipe.title} must keep T3 empty and ENTRIES off`);
  assert(!text.includes("EVERY OFF"), `${recipe.title} must keep slow evolution enabled`);
  assert((text.match(/EVOLVE:/g) || []).length >= 3, `${recipe.title} must evolve all three active tracks`);
  assert(text.includes("GLO > CHAIN") && text.includes("GLO > PIECE"), `${recipe.title} needs long-form arrangement and an ending`);
  assert(!/\*\*(?:Play it|Change it):|\b(?:to taste|low density|warm bass|choose a sound|about \d+|around \d+)\b/i.test(text), `${recipe.title} contains vague or live-performance wording`);
  assert(!/MODE EUCLID[^.]*\bDENS\b/i.test(text), `${recipe.title} incorrectly uses DENS with EUCLID`);
  assert(!/KNOB 1 EVERY/i.test(text), `${recipe.title} assigns EVOLVE EVERY to the wrong knob`);
  assert(!/FORM[^.]*KNOB 4 EVERY/i.test(text), `${recipe.title} assigns FORM's timing to the wrong knob`);
}

const recipeFiles = await readdir(resolve(root, "recipes"));
assert(recipeFiles.length === 1 && recipeFiles[0] === "lofi.md", `Only recipes/lofi.md should remain; found ${recipeFiles.join(", ")}`);
for (const filename of ["README.md", "BEGINNER-GUIDE.md", "recipes/lofi.md"]) {
  const source = await readFile(resolve(root, filename), "utf8");
  for (const match of source.matchAll(/\[[^\]]+\]\(([^)#]+)(?:#[^)]+)?\)/g)) {
    const target = match[1];
    if (/^(?:https?:|mailto:)/.test(target)) continue;
    try { await access(resolve(root, dirname(filename), target)); }
    catch { failures.push(`${filename} links to missing file: ${target}`); }
  }
}

const html = await readFile(resolve(root, "site/index.html"), "utf8");
assert(!html.includes('id="ink-select"'), "Ink colors must not use a dropdown");
assert(!html.includes('id="tracks-select"'), "The track-count selector should be removed");
assert(html.includes('id="random-picker"'), "The website is missing its random recipe button");
assert(html.includes("Random recipe"), "The random recipe button should be clearly labeled");
const app = await readFile(resolve(root, "site/app.js"), "utf8");
assert(!app.includes("favorite-button") && !app.includes("favorite-detail") && !app.includes("tessera-recipe-favorites"), "Favorite controls and saved favorites should be removed");
assert(!html.includes('id="recipe-select"') && !html.includes('id="search"'), "Recipe picker and text search should be removed");
assert(!/(?:type|version|steps)-select/.test(html), "Track count must be the only recipe selector filter");
assert((html.match(/class="ink-swatch/g) || []).length === 9, "Expected the nine single-color Tessera inks as square buttons");
assert(!/data-ink="(?:mosaic|sunset|ocean|neon)"/.test(html), "Multi-color ink themes must not be offered");
for (const match of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
  const target = match[1].split("?")[0];
  if (/^(?:https?:|mailto:)/.test(target)) continue;
  try { await access(resolve(root, "site", target)); }
  catch { failures.push(`site/index.html references missing asset: ${target}`); }
}

try {
  const tag = execFileSync("git", ["-C", resolve(root, "vendor/tessera"), "describe", "--tags", "--exact-match", "HEAD"], { encoding: "utf8" }).trim();
  assert(/^v\d+\.\d+(?:\.\d+)?/.test(tag), `Submodule tag is not a Tessera release: ${tag}`);
} catch {
  failures.push("Tessera submodule is not pinned to an exact release tag");
}

const allText = data.recipes.flatMap((recipe) => recipe.steps).join(" ");
for (const feature of ["TURING", "MARKOV", "CONSTL", "SERIES", "BOUNCE", "AWAKE", "POLY", "MORPH", "EUCLID", "CHORD", "TIDE", "SWARM", "DRIFT", "ECHO", "TAPE", "FILTER", "CHORUS", "ROOM", "REVERB", "ENERGY", "FORM", "CHAIN", "ENTRIES"]) {
  assert(allText.includes(feature), `The recipe set does not exercise ${feature}`);
}
const mainSounds = data.recipes.map((recipe) => recipe.steps[0].match(/T1 (?:FM6|ORACLE|TRIO|PHYS) (.+?)(?:, T2)/)?.[1]);
assert(mainSounds.every(Boolean), "Every recipe must name its main sound");
assert(new Set(mainSounds).size === data.recipes.length, "Each recipe should use a different main sound");
for (const kit of ["808 KIT", "909 KIT"]) {
  assert(data.recipes.filter((recipe) => recipe.steps[0].includes(`T4 DRUM ${kit}`)).length >= 5, `The ${kit} is underrepresented`);
}
const distinctArrangements = new Set(data.recipes.map((recipe) => recipe.note).filter(Boolean));
assert(distinctArrangements.size === data.recipes.length, `Expected a distinct arrangement note for every recipe, found ${distinctArrangements.size}`);
if (failures.length) {
  console.error(failures.map((failure) => `- ${failure}`).join("\n"));
  process.exit(1);
}
console.log("Repository checks passed: 20 three-track lo-fi recipes, slow evolution, sound diversity, links, assets, and release pin are valid.");
