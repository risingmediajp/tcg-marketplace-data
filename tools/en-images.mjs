// TCGplayer product, daily market prices and photo for EVERY English card (same source and etiquette
// as jp-prices.mjs: tcgcsv.com, TCGplayer category 3 "Pokemon"). Prices are fresher than TCGdex's and
// exist for cards TCGdex has none for (old promos); photos cover the ~1,600 cards TCGdex has no image
// for (Shiny Vaults, Trainer Galleries, trainer kits, promos…).
// Set matching: TCGdex's official abbreviation vs TCGplayer's (punctuation-insensitive), else the set's
// name contained in the group's name, else release date within 3 days. Card matching: printed number,
// and the product name must agree with the card name (both English) when a group has several candidates
// or when the set was matched loosely.
// Writes dist/tcgplayer-en.json: { updated, cards: { <enId>: [productId, { holofoil: 9.5, … } | null, hasImage 0|1] } }
// (same shape as tcgplayer-ja.json). Cached in cache/tcgcsv-en.json (committed), reused while tcgcsv is unchanged.
// McDonald's sets TCGdex doesn't list yet are created from TCGplayer (index-en.json); any other recent
// release without a set is named in the log.
// Usage: node tools/en-images.mjs   (after build.mjs — needs dist/index-en.json)

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addNewSets, isNewRelease, MIN_NEW_CARDS } from './new-sets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data-pipeline');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(DIST, 'tcgplayer-en.json');
const BASE = 'https://tcgcsv.com/tcgplayer/3';
const UA = { 'User-Agent': 'TCGMarketplaceData/1.0 (+https://github.com/risingmediajp/tcg-marketplace-data)' };
const CACHE_FILE = path.join(ROOT, 'cache', 'tcgcsv-en.json');
const MIN_CARDS = 5000;
const KEY = { Holofoil: 'holofoil', Normal: 'normal', 'Reverse Holofoil': 'reverse-holofoil', '1st Edition Holofoil': '1st-edition-holofoil', '1st Edition': '1st-edition-normal', Unlimited: 'unlimited-normal', 'Unlimited Holofoil': 'unlimited-holofoil' };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function get(url) {
  for (let i = 1; ; i++) {
    try {
      await sleep(120);
      const r = await fetch(url, { headers: UA });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()).results ?? [];
    } catch (e) {
      if (i >= 3) throw new Error(`${url}: ${e.message}`);
      await sleep(2000 * i);
    }
  }
}
const normNum = (n) => { const s = String(n ?? '').split('/')[0].trim(); return /^\d+$/.test(s) ? String(Number(s)) : s.toUpperCase(); };
// Accent-insensitive: TCGplayer writes "Pokemon Breeder", TCGdex "Pokémon Breeder".
const alnum = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
// "Charizard ex - 199/165" / "Noivern (1/30)" → "charizardex" / "noivern"
const productName = (p) => alnum(p.name.replace(/\s*[-–(]\s*[A-Za-z0-9]+\/\d+\)?\s*$/, '').replace(/\s*\(.*\)\s*$/, '').replace(/\s*\[.*\]\s*$/, ''));
// A bracket marks a variant print unless it is a kit disambiguator: "(#1)" or "(Sylveon)".
const isVariant = (p) => /\(/.test(p.name) && !/\((#\d+|[A-Z][a-z]+)\)\s*$/.test(p.name);
const day = (d) => Date.parse(String(d).slice(0, 10)) / 864e5;
// TCGdex "<era> Black Star Promos" sets → TCGplayer's group names.
const PROMO_GROUPS = {
  hgssp: 'HGSS Promos', bwp: 'Black and White Promos', xyp: 'XY Promos', smp: 'SM Promos', dpp: 'Diamond and Pearl Promos',
  swshp: 'SWSH: Sword & Shield Promo Cards', svp: 'SV: Scarlet & Violet Promo Cards', mep: 'ME: Mega Evolution Promo',
};

// TCGdex adds the yearly McDonald's set late: build it from TCGplayer, in TCGdex's style ("2026me-1").
async function mcdonalds(ix, groups) {
  const found = [];
  const species = ix.species.map(([dex, name]) => [dex, name.toLowerCase()]).sort((a, b) => b[1].length - a[1].length);
  const kin = [...ix.sets].reverse().find((s) => s.serie === 'mc');
  for (const g of groups.filter((x) => /mcdonald/i.test(x.name) && isNewRelease(x))) {
    const year = g.name.match(/20\d\d/)?.[0] ?? g.publishedOn.slice(0, 4);
    if (!kin || ix.sets.some((s) => /mcdonald/i.test(s.name) && s.name.includes(year))) continue;
    const products = (await get(`${BASE}/${g.groupId}/products`)).filter((p) => !isVariant(p));
    const prices = await get(`${BASE}/${g.groupId}/prices`);
    const ext = (p, k) => (p.extendedData ?? []).find((e) => e.name === k)?.value;
    const id = `${year}me`;
    const rows = new Map();
    for (const p of products) {
      const num = ext(p, 'Number');
      if (!num || rows.has(normNum(num))) continue;
      const kinds = prices.filter((x) => x.productId === p.productId && (x.marketPrice ?? x.midPrice) > 0).map((x) => x.subTypeName);
      const holo = kinds.includes('Holofoil');
      const vb = (kinds.includes('Reverse Holofoil') ? 2 : 0) | (holo ? 4 : 0) | (kinds.includes('Normal') || !holo ? 1 : 0);
      const hit = species.find(([, s]) => ` ${p.name.toLowerCase()} `.includes(` ${s} `));
      rows.set(normNum(num), [`${id}-${normNum(num)}`, p.name.replace(/\s*-\s*\d+\/\d+\s*$/, ''), normNum(num), hit ? [hit[0]] : [], ext(p, 'Rarity') ?? '', vb]);
    }
    if (rows.size < MIN_NEW_CARDS) continue;
    const list = [...rows.values()].sort((a, b) => Number(a[2]) - Number(b[2]));
    const official = Number(ext(products.find((p) => ext(p, 'Number')), 'Number').split('/')[1]) || list.length;
    found.push({ set: { id, name: `McDonald's Collection ${year}`, serie: kin.serie, serieName: kin.serieName, date: g.publishedOn.slice(0, 10), official, total: list.length, abbr: g.abbreviation ?? '', logo: '', tcgp: 1 }, rows: list });
    log(`tcgplayer-en: new set ${id} "${g.name}": ${list.length} cards`);
  }
  return found;
}

async function sync(ix) {
  const groups = await get(`${BASE}/groups`);
  const newSets = await mcdonalds(ix, groups);
  addNewSets(ix, newSets);
  const need = new Map(); // setIndex -> Map(num -> [card])
  for (const c of ix.cards) {
    const [id, name, si, localId] = c;
    if (!need.has(si)) need.set(si, new Map());
    const k = normNum(localId);
    (need.get(si).get(k) ?? need.get(si).set(k, []).get(k)).push({ id, name: alnum(name) });
  }
  const used = new Set();
  const byAbbr = new Map(groups.filter((g) => g.abbreviation).map((g) => [alnum(g.abbreviation), g]));
  const out = {};
  let matchedSets = 0;
  for (const [si, byNum] of need) {
    const s = ix.sets[si];
    let cands = [], loose = false;
    const a = byAbbr.get(alnum(s.abbr));
    const kit = s.name.match(/trainer kit.*?\((.+?)\)/i);         // "XY trainer Kit (Noivern)", "EX trainer Kit 2 (Minun)"
    const mcd = s.name.match(/mcdonald.*?(\d{4})/i);                // "McDonald's Collection 2021"
    const promo = PROMO_GROUPS[s.id];                              // "HGSS Black Star Promos" → "HGSS Promos"
    if (a) cands = [a];
    else if (promo) { cands = groups.filter((g) => alnum(g.name) === alnum(promo)); loose = true; }
    else if (kit) { cands = groups.filter((g) => /trainer kit/i.test(g.name) && alnum(g.name).includes(alnum(kit[1]))); loose = true; }
    else if (mcd) { cands = groups.filter((g) => /mcdonald/i.test(g.name) && (g.name.includes(mcd[1]) || alnum(g.abbreviation) === `m${mcd[1].slice(2)}`)); loose = true; }
    else {
      const n = alnum(s.name);
      cands = groups.filter((g) => n.length >= 6 && alnum(g.name).includes(n));
      if (!cands.length && s.date) cands = groups.filter((g) => Math.abs(day(g.publishedOn) - day(s.date)) <= 3);
      loose = true;
    }
    if (!cands.length) continue;
    let best = null, bestHits = 0, bestGroup = null;
    for (const g of cands.slice(0, 4)) {
      let products, prices;
      try { products = await get(`${BASE}/${g.groupId}/products`); prices = await get(`${BASE}/${g.groupId}/prices`); } catch (e) { console.log(`::warning::${e.message}`); continue; }
      const priceBy = new Map();
      for (const p of prices) {
        const v = p.marketPrice ?? p.midPrice;
        if (!(v > 0) || !KEY[p.subTypeName]) continue;
        if (!priceBy.has(p.productId)) priceBy.set(p.productId, {});
        priceBy.get(p.productId)[KEY[p.subTypeName]] = v;
      }
      const hasImg = (p) => (p.imageCount > 0 || p.imageUrl ? 1 : 0);
      const prodById = new Map(products.map((p) => [p.productId, p]));
      const hits = [];
      // Groups whose singles carry no number (My First Battle): match by name alone when unique.
      const allCards = [...byNum.values()].flat();
      const byName = new Map();
      for (const c of allCards) (byName.get(c.name) ?? byName.set(c.name, []).get(c.name)).push(c);
      for (const p of products) {
        const num = (p.extendedData ?? []).find((e) => e.name === 'Number')?.value;
        if (!num) {
          const cs = byName.get(productName(p));
          if (cs?.length === 1 && !/\(/.test(p.name)) hits.push([cs[0].id, p.productId, 1]);
          continue;
        }
        const pn = productName(p);
        let cs = byNum.get(normNum(num));
        // Numbers that don't line up (30th Classic Collection reprints keep their original numbers): by name.
        if (!cs) { const byN = byName.get(pn); if (byN?.length === 1) { hits.push([byN[0].id, p.productId, isVariant(p) ? 0 : 1]); } continue; }
        // Several cards share a number (kits, sub-sets) or the set match was loose: the name must agree.
        const card = cs.length === 1 && !loose ? cs[0] : cs.find((c) => c.name === pn || (pn && (c.name.startsWith(pn) || pn.startsWith(c.name))));
        if (card) hits.push([card.id, p.productId, isVariant(p) ? 0 : 1]);
      }
      // Leftovers: a card whose name matches exactly one product in the group gets that product even when
      // the numbers don't line up (kits list "Pokémon Collector" once for both copies; variant letters).
      const taken = new Set(hits.map((h) => h[0]));
      const prodByName = new Map();
      for (const p of products) (prodByName.get(productName(p)) ?? prodByName.set(productName(p), []).get(productName(p))).push(p);
      for (const c of allCards) {
        if (taken.has(c.id)) continue;
        const ps = prodByName.get(c.name);
        if (ps?.length === 1) hits.push([c.id, ps[0].productId, isVariant(ps[0]) ? 0 : 1]);
      }
      if (hits.length > bestHits) { bestHits = hits.length; bestGroup = g.groupId; best = hits.map((h) => [...h, priceBy.get(h[1]) ?? null, hasImg(prodById.get(h[1]))]); }
    }
    if (!best || (loose && bestHits < Math.min(5, byNum.size) )) continue;
    matchedSets++;
    used.add(bestGroup);
    for (const [id, pid, plain, prices, img] of best) if (!out[id] || plain) out[id] = [pid, prices, img];
  }
  log(`tcgplayer-en: ${matchedSets}/${need.size} sets matched, ${Object.keys(out).length} cards (${Object.values(out).filter((v) => v[1]).length} priced, ${Object.values(out).filter((v) => v[2]).length} pictured)`);
  const unlisted = groups.filter((g) => isNewRelease(g) && g.abbreviation && !used.has(g.groupId));
  if (unlisted.length) log(`tcgplayer-en: recent releases without a set here: ${unlisted.map((g) => `${g.name} (${String(g.publishedOn).slice(0, 10)})`).join('; ')}`);
  return { cards: out, newSets };
}

const ix = JSON.parse(await fs.readFile(path.join(DIST, 'index-en.json'), 'utf8'));
const lastUpdated = (await (await fetch('https://tcgcsv.com/last-updated.txt', { headers: UA })).text()).trim();
const prev = JSON.parse(await fs.readFile(CACHE_FILE, 'utf8').catch(() => 'null'));
const prevOk = prev?.v === 2 && Object.keys(prev.cards ?? {}).length >= MIN_CARDS;
let result = prevOk ? prev : null;
if (prevOk && prev.lastUpdated === lastUpdated) {
  log(`tcgplayer-en: tcgcsv unchanged since ${lastUpdated}, reusing ${Object.keys(prev.cards).length} cards`);
} else {
  const { cards, newSets } = await sync(ix);
  if (Object.keys(cards).length >= MIN_CARDS) {
    result = { v: 2, lastUpdated, updated: new Date().toISOString(), cards, newSets };
    await fs.writeFile(CACHE_FILE, JSON.stringify(result));
  } else console.log('::warning::too few English images matched — republishing the previous sync');
}
if (result) addNewSets(ix, result.newSets); // no-op for sets already added by this run's sync
if (result?.newSets?.length) await fs.writeFile(path.join(DIST, 'index-en.json'), JSON.stringify(ix));
if (result) await fs.writeFile(OUT, JSON.stringify({ updated: result.updated, cards: result.cards }));
