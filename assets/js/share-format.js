import catalog from '../data/share-catalog-v2.json' with {type: 'json'};

// The catalog order is part of the v2 format. Names outside it are stored as text.
const territoryIds = new Map(catalog.territories.map((name, index) => [name, index]));
const knownUpgrades = new Set(catalog.upgrades);

function packUpgrades(upgrades) {
  if (Object.entries(upgrades).some(([name, level]) =>
    !knownUpgrades.has(name) || !Number.isInteger(level) || level < 1 || level > 35)) {
    return upgrades;
  }
  return catalog.upgrades.map(name => (upgrades[name] ?? 0).toString(36)).join('').replace(/0+$/, '');
}

function unpackUpgrades(packed) {
  if (typeof packed !== 'string') return packed;
  if (packed.length > catalog.upgrades.length || !/^[0-9a-z]*$/.test(packed)) {
    throw new Error('Invalid packed upgrades');
  }
  return Object.fromEntries([...packed].flatMap((level, index) =>
    level === '0' ? [] : [[catalog.upgrades[index], parseInt(level, 36)]]));
}

function packTributes(tributes) {
  return tributes && Object.keys(tributes).length === catalog.tributes.length &&
    catalog.tributes.every(resource => Object.hasOwn(tributes, resource)) ?
    catalog.tributes.map(resource => tributes[resource]) : tributes ?? null;
}

function unpackTributes(packed) {
  if (!Array.isArray(packed)) return packed;
  if (packed.length !== catalog.tributes.length) throw new Error('Invalid packed tributes');
  return Object.fromEntries(catalog.tributes.map((resource, index) => [resource, packed[index]]));
}

export function packSetup(setup) {
  let previousId = 0;
  let previousSettings;
  const rows = Object.entries(setup.territories).map(([name, territory]) => {
    const id = territoryIds.get(name);
    const reference = id === undefined ? name : id - previousId;
    previousId = id ?? previousId;
    const settings = [territory.treasury ?? null, packUpgrades(territory.upgrades ?? {})];
    const key = JSON.stringify(settings);
    const row = key === previousSettings ? [reference] : [reference, ...settings];
    previousSettings = key;
    return row;
  });
  return [territoryIds.get(setup.hq) ?? setup.hq ?? null, rows, packTributes(setup.tributes)];
}

export function unpackSetup(packed) {
  if (!Array.isArray(packed) || packed.length !== 3 || !Array.isArray(packed[1]) || packed[1].length > 4096) {
    throw new Error('Invalid packed setup');
  }
  const [hq, rows, tributes] = packed;
  if (hq !== null && typeof hq !== 'string' && (!Number.isInteger(hq) || !catalog.territories[hq])) {
    throw new Error('Invalid packed HQ');
  }
  const territories = new Map();
  let previousId = 0;
  let settings;
  for (const row of rows) {
    if (!Array.isArray(row) || (row.length !== 3 && (row.length !== 1 || settings === undefined))) {
      throw new Error('Invalid packed territory');
    }
    const [reference, treasury, upgrades] = row;
    let name = reference;
    if (Number.isInteger(reference)) {
      previousId += reference;
      name = catalog.territories[previousId];
    }
    if (typeof name !== 'string' || territories.has(name)) throw new Error('Invalid packed territory name');
    if (row.length === 3) settings = {treasury, upgrades: unpackUpgrades(upgrades)};
    territories.set(name, settings);
  }
  return {hq: typeof hq === 'number' ? catalog.territories[hq] : hq,
    territories: Object.fromEntries(territories), tributes: unpackTributes(tributes)};
}
