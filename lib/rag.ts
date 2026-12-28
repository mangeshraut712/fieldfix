import fs from "node:fs";
import path from "node:path";
import type { Source } from "./types";

export interface ManualDoc {
  id: string;
  title: string;
  url: string;
  chunks: string[];
}

const STOP = new Set(
  "a an the and or of to in on is it at for with by be as from this that if not do does are was can will your you into anything something nothing".split(" "),
);

// Light suffix stripping so singular and plural forms meet: "brakes" and "brake"
// both become "brake", "switches" and "switch" both become "switch".
export function stem(t: string): string {
  // Leave short words alone so "ring", "bring" and "string" keep their stem.
  // "housing" / "house" (cable housing in the derailleur manual). The regular
  // -ing rule would otherwise yield "hous".
  if (t === "housing" || t === "housings") return "house";
  // laptop-fan: "damage its bearing". The regular -ing rule yields "bear",
  // so "bearings" (which only drops -s) cannot meet "bearing".
  if (t === "bearing") return "bearing";
  // chain-wear: "wears the cassette and chainrings". "chainrings" only drops
  // -s and stays "chainring", but the singular ends in -ing, so the regular
  // rule yields "chainr" and "chainring" retrieves nothing.
  if (t === "chainring") return "chainring";
  // laptop-fan: "A fan that grinds, rattles, or never spins".
  // The regular -ing rule yields "rattl", which cannot meet "rattle".
  if (t === "rattling") return "rattle";
  // derailleur: "slow to climb to larger cogs" / "slow to drop".
  if (t === "slowly") return "slow";
  // chain-wear / faucet / derailleur: "worn chain", "worn cartridge",
  // "worn cable", versus titles and body text that say "wear".
  if (t === "worn") return "wear";
  // washer-drain title is "Washing machine will not drain"; a "washer"
  // query must meet "washing".
  if (t === "washer" || t === "washers") return "wash";
  // "taking" / "take" in the faucet manual ("before taking anything apart").
  // The regular -ing rule leaves "taking" alone because the remainder is short.
  if (t === "taking") return "take";
  // faucet: "Remove the handle cap". The regular -ing rule yields "remov".
  if (t === "removing" || t === "removed") return "remove";
  // chain-wear: "Measure with a chain checker".
  if (t === "measured" || t === "measurement" || t === "measuring") return "measure";
  // chain-wear / derailleur: "skips under load", "skipping that cable tension cannot fix".
  if (t === "skipped") return "skip";
  // derailleur: "shift to the smallest cog", "ghost shifting".
  if (t === "shifted") return "shift";
  // chain-wear: "apply one drop of lubricant per roller".
  if (t === "lubricant" || t === "lubrication") return "lubricate";
  if (t === "lubricated" || t === "lubricating") return "lubricate";
  // faucet: "Reassemble in reverse order".
  if (t === "reassemble" || t === "reassembled" || t === "assembling" || t === "assembled" || t === "reassembling") return "assemble";
  // chain-wear: "Chains elongate as pins and rollers wear."
  if (t === "elongation" || t === "elongated") return "elongate";
  // laptop-fan: "Blow compressed air into the intake and exhaust vents".
  if (t === "compressed") return "compress";
  // derailleur: "a bent hanger causes skipping". "causing" would otherwise become "caus".
  if (t === "caused" || t === "causing") return "cause";
  // "Fixing" is the first word of the faucet manual title (counted twice in BM25).
  // The regular -ing rule leaves it alone because the remainder is short.
  if (t === "fixing") return "fix";
  // Past participles in the bundled manuals: "the chain replaced",
  // "O-rings coated with ... grease", "the drain hose is not kinked".
  if (t === "replaced") return "replace";
  if (t === "coated") return "coat";
  if (t === "kinked") return "kink";
  // laptop-fan: "needs replacement" / "can be replaced" should meet a
  // "replacing the fan" or "replace the fan" query.
  if (t === "replacement" || t === "replacing") return "replace";
  // derailleur manual title: "Rear derailleur adjustment" (counted twice in BM25).
  if (t === "adjustment") return "adjust";
  if (t === "adjusted") return "adjust";
  // chain-wear: "Clean the chain with degreaser".
  if (t === "cleaned") return "clean";
  // washer / laptop-fan: "Unplug the washer", "unplug the charger".
  if (t === "unplugged") return "unplug";
  // washer: "unscrew the pump filter counterclockwise".
  if (t === "unscrewed") return "unscrew";
  // washer: "will not drain" / "confirm it drains" / "does not drain".
  if (t === "drained") return "drain";
  // laptop-fan: "so it does not overspin and damage its bearing".
  if (t === "damaged") return "damage";
  // washer: "the filter and the opening". "openings" only drops -s, so it
  // cannot meet "opening", which the regular -ing rule stems to "open".
  if (t === "openings") return "open";
  // faucet: "Plug the drain so small parts are not lost".
  if (t === "plugged") return "plug";
  // chain-wear: "Rust or stiff links should be freed or the chain replaced".
  if (t === "rusted") return "rust";
  // faucet: "O-rings coated with silicone plumber's grease".
  if (t === "greased" || t === "greasing") return "grease";
  if (t.endsWith("ing") && t.length - 3 >= 4) {
    const s = t.slice(0, -3);
    // "skipping" / "skip", "running" / "run": drop the consonant doubled before -ing.
    // Leave "falling" / "fall" and "missing" / "miss" alone (ll, ss, zz).
    if (s.length >= 3 && s[s.length - 1] === s[s.length - 2] && !/[lsz]/.test(s[s.length - 1])) {
      return s.slice(0, -1);
    }
    return s;
  }
  // "thieves" / "thief". The -ives rule below would otherwise yield "thife".
  if (t === "thieves") return "thief";
  // "loaves" / "loaf". Leave "waves" / "wave" to the regular -s rule.
  if (t.endsWith("oaves") && t.length >= 6) return `${t.slice(0, -3)}f`;
  // "scarves" / "scarf", "wharves" / "wharf".
  if (t.endsWith("arves") && t.length >= 7) return `${t.slice(0, -3)}f`;
  // "hooves" / "hoof".
  if (t.endsWith("ooves") && t.length >= 6) return `${t.slice(0, -3)}f`;
  // Only "knives" and "wives" take this form; "drives" / "drive" stay on the regular -s rule.
  if (t === "knives" || t === "wives") return `${t.slice(0, -4)}ife`;
  // "shelves" / "shelf", "wolves" / "wolf", "halves" / "half", "calves" / "calf".
  // Leave "valves" / "valve" and "solves" / "solve" on the regular -s rule.
  if (t === "shelves" || t === "wolves" || t === "halves" || t === "calves") return `${t.slice(0, -3)}f`;
  // "batteries" / "battery", "accessories" / "accessory". Leave short words like "pies" alone.
  if (t.endsWith("ies") && t.length - 3 >= 3) return `${t.slice(0, -3)}y`;
  // "tomatoes" / "tomato", "heroes" / "hero". Leave "oe" singulars that only add -s
  // ("shoes" / "shoe", "canoes" / "canoe", "throes" / "throe").
  if (t.endsWith("oes") && t.length >= 6 && t !== "canoes" && t !== "throes") return t.slice(0, -2);
  // "buses"/"bus", "gases"/"gas", "atlases"/"atlas". A generic "drop -es when the
  // remainder ends in s" rule would also turn "hoses" into "hos".
  if (t === "buses" || t === "gases" || t === "atlases" || t === "aliases" || t === "biases") return t.slice(0, -2);
  // "quizzes"/"quiz", "whizzes"/"whiz". The regular -zes rule would leave the
  // doubled z ("quizz"). Leave short words like "fizzes"/"fizz" on that rule.
  if (t.endsWith("izzes") && t.length >= 7) return t.slice(0, -3);
  // "waltzes"/"waltz", "quartzes"/"quartz". Silent-e singulars such as "sizes"/"size"
  // and "bronzes"/"bronze" stay on the regular -s rule.
  if (/(ss|x|zz|tz|ch|sh)es$/.test(t)) return t.slice(0, -2);
  // "bus", "gas", "focus" and "chassis" are singular already.
  if (t.endsWith("s") && !/(ss|us|is|as)$/.test(t)) return t.slice(0, -1);
  return t;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    // Keep the one-letter prefix even with typographic dashes or copied spacing.
    .replace(/\bo\s*(?:[-\u2010-\u2014]\s*)?rings?\b/g, "oring")
    // laptop-fan: "opening the heatsink" should meet "heat sink".
    .replace(/heatsink/g, "heat sink")
    // Gauge readings like .5% and 0.50% should match the manual's 0.5%.
    // Normalize only percentages, without rounding nearby measurements.
    .replace(/(^|[^\w.])(\d*)\.(\d+)(?=\s*%)/g, (_, prefix, whole: string, fraction) => {
      const digits = fraction.replace(/0+$/, "");
      const integer = whole.replace(/^0+/, "") || "0";
      return prefix + integer + (digits ? "." + digits : "");
    })
    // Keep decimal points between digits so "0.5%" and "0.75%" stay as numbers
    // instead of being dropped or becoming "75".
    .replace(/(\d)\.(\d)/g, "$1\u0000$2")
    .replace(/[^a-z0-9\s\u0000]/g, " ")
    .replace(/\u0000/g, ".")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map(stem)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

export function parseManual(raw: string): ManualDoc {
  // Accept CRLF files (e.g. a Windows checkout); otherwise every manual fails to load.
  // Editors such as Windows Notepad prepend a UTF-8 BOM, which would hide the opening "---".
  const m = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error("manual missing front matter");
  const meta = Object.fromEntries(
    m[1].split("\n").map((l) => {
      const i = l.indexOf(":");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
  );
  const chunks = m[2].split("\n").map((s) => s.trim()).filter(Boolean);
  return { id: meta.id, title: meta.title, url: meta.url, chunks };
}

let cache: ManualDoc[] | null = null;
export function loadManuals(dir?: string): ManualDoc[] {
  const defaultDir = path.join(process.cwd(), "data", "manuals");
  const isDefault = dir === undefined || path.resolve(dir) === defaultDir;
  if (isDefault && cache) return cache;
  const docs = fs
    .readdirSync(dir ?? defaultDir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => parseManual(fs.readFileSync(path.join(dir ?? defaultDir, f), "utf8")));
  // Only the default directory is cached; a custom dir must not replace it.
  if (isDefault) cache = docs;
  return docs;
}


/** Pick the chunks that actually overlap the query, keeping document order. */
export function excerptForQuery(chunks: string[], queryTerms: string[], n = 2): string {
  const q = new Set(queryTerms);
  const ranked = chunks
    .map((chunk, index) => ({
      chunk,
      index,
      score: tokenize(chunk).reduce((sum, token) => sum + (q.has(token) ? 1 : 0), 0),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const hits = ranked.filter((row) => row.score > 0).slice(0, n);
  const picked = (hits.length > 0 ? hits : ranked.slice(0, n)).sort((a, b) => a.index - b.index);
  return picked.map((row) => row.chunk).join("\n");
}

// BM25 over whole documents (title counts twice), returning the top chunks of the best docs.
export function retrieve(query: string, docs: ManualDoc[], k = 2): Source[] {
  const q = tokenize(query);
  if (q.length === 0) return [];
  const docTokens = docs.map((d) => tokenize(`${d.title} ${d.title} ${d.chunks.join(" ")}`));
  const avg = docTokens.reduce((s, t) => s + t.length, 0) / docs.length;
  const df = new Map<string, number>();
  for (const toks of docTokens) for (const t of new Set(toks)) df.set(t, (df.get(t) ?? 0) + 1);
  const k1 = 1.4;
  const b = 0.75;
  const scored = docs.map((d, i) => {
    const toks = docTokens[i];
    let score = 0;
    for (const term of new Set(q)) {
      const tf = toks.filter((t) => t === term).length;
      if (!tf) continue;
      const n = df.get(term) ?? 0;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      score += (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * toks.length) / avg));
    }
    return { d, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map(({ d }) => ({ id: d.id, title: d.title, url: d.url, excerpt: excerptForQuery(d.chunks, q) }));
}
