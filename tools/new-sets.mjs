// Sets TCGdex doesn't list at all (it can lag a release by months: M7 Aura Seeker, McDonald's 2026),
// created from TCGplayer by jp-prices.mjs / en-images.mjs. Headers carry `tcgp: 1` so the name, scan and
// logo tools know the set's code isn't confirmed by TCGdex and must be double-checked. Ids follow
// TCGdex's own style, so when TCGdex adds the set its version takes over under the same card ids.

// Only releases from here on: older unlisted groups are starter decks and odds and ends.
export const NEW_SINCE = '2026-07-01';
export const MIN_NEW_CARDS = 10;
export const isNewRelease = (g) => {
  const d = String(g.publishedOn).slice(0, 10);
  return d >= NEW_SINCE && d <= new Date().toISOString().slice(0, 10);
};

// newSets: [{ set: <header>, rows: [[id, name, localId, dex, rarity, variantBits], …] }]
// Adds each set the index has no cards for, and keeps the sets in release order. Returns cards added.
export function addNewSets(ix, newSets = []) {
  const withCards = new Set(ix.cards.map((c) => c[2]));
  const rarityIdx = (r) => { let i = ix.rarities.indexOf(r); if (i < 0) { i = ix.rarities.length; ix.rarities.push(r); } return i; };
  let added = 0;
  for (const { set, rows } of newSets) {
    let si = ix.sets.findIndex((s) => s.id.toLowerCase() === set.id.toLowerCase());
    if (si >= 0 && withCards.has(si)) continue; // TCGdex has it now
    if (si < 0) si = ix.sets.push({ ...set }) - 1;
    for (const [id, name, localId, dex, rarity, vb] of rows) { ix.cards.push([id, name, si, localId, dex, rarityIdx(rarity), vb, 0]); added++; }
  }
  if (added) {
    const order = ix.sets.map((s, i) => i).sort((a, b) => (ix.sets[a].date || '').localeCompare(ix.sets[b].date || '') || a - b);
    const to = new Map(order.map((old, now) => [old, now]));
    ix.sets = order.map((i) => ix.sets[i]);
    for (const c of ix.cards) c[2] = to.get(c[2]);
    ix.cards = ix.cards.map((c, i) => [c, i]).sort((a, b) => a[0][2] - b[0][2] || a[1] - b[1]).map(([c]) => c);
  }
  return added;
}
