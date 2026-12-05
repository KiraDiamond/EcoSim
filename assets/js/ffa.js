import territoryData from '../data/territories.json' with {type: 'json'};
import ffaTerritories from '../data/ffa-territories.json' with {type: 'json'};

const areaLabels = new Map([
  ['Lutho', 'Lutho FFA'],
  ['Troms Lake', 'Troms FFA'],
  ['Nexus of Light', 'Nexus of Light FFA'],
  ['Mycelial Expanse', 'Mycelial Expanse FFA'],
  ['Big Mushroom Cave', 'Big Mushroom Cave FFA'],
]);

function groupAreas() {
  const remaining = new Set(ffaTerritories);
  const areas = [];
  for (const start of remaining) {
    remaining.delete(start);
    const members = [start];
    for (const name of members) {
      for (const neighbor of territoryData[name].connections) {
        if (remaining.delete(neighbor)) members.push(neighbor);
      }
    }
    const label = members.map(name => areaLabels.get(name)).find(Boolean) ?? `${start} FFA`;
    areas.push({label, members});
  }
  return areas;
}

export const ffaAreas = groupAreas();

export function queueCosts(owned, hq, taxPercent) {
  if (owned.size === 0) return new Map(ffaTerritories.map(name => [name, 0]));
  if (!owned.has(hq)) return new Map();

  // Leaving a foreign territory adds one taxed stop. The destination itself is untaxed.
  const stopsByName = new Map([[hq, 0]]);
  const routesByTaxedStops = [[hq]];
  for (const [stops, routes] of routesByTaxedStops.entries()) {
    for (const name of routes) {
      if (stopsByName.get(name) !== stops) continue;
      const nextStops = stops + (owned.has(name) ? 0 : 1);
      for (const neighbor of territoryData[name].connections) {
        if (nextStops >= (stopsByName.get(neighbor) ?? Infinity)) continue;
        stopsByName.set(neighbor, nextStops);
        (routesByTaxedStops[nextStops] ??= []).push(neighbor);
      }
    }
  }

  const baseCost = [200, 800, 2000, 4000][Math.min(owned.size, 4) - 1];
  const multiplier = 1 + taxPercent / 100;
  return new Map(ffaTerritories.filter(name => !owned.has(name) && stopsByName.has(name))
      .map(name => [name, Math.round(baseCost * multiplier ** stopsByName.get(name))]));
}

const emeralds = new Intl.NumberFormat('en');
const compact = new Intl.NumberFormat('en', {notation: 'compact', maximumFractionDigits: 1});

export function createFfaView(panel, readClaim) {
  const taxInput = panel.querySelector('#ffaTax');
  const claimStatus = panel.querySelector('#ffaClaim');
  const areaTemplate = panel.querySelector('#ffaAreaTemplate');
  const areaList = panel.querySelector('#ffaAreas');
  const areas = ffaAreas.map(({label, members}) => {
    const card = areaTemplate.content.firstElementChild.cloneNode(true);
    card.querySelector('h2').textContent = label;
    card.querySelector('summary').textContent = `${members.length} territories`;
    const membersList = card.querySelector('ul');
    const memberPrices = new Map();
    for (const name of members) {
      const item = document.createElement('li');
      const price = document.createElement('span');
      item.append(document.createTextNode(name), price);
      membersList.appendChild(item);
      memberPrices.set(name, price);
    }
    areaList.appendChild(card);
    return {memberPrices, range: card.querySelector('.ffa-range'), total: card.querySelector('.ffa-total'),
      queueStatus: card.querySelector('.ffa-queue-status')};
  });

  function render() {
    const {owned, hq} = readClaim();
    const tax = taxInput.valueAsNumber;
    const validTax = Number.isFinite(tax) && taxInput.validity.valid;
    const costs = validTax ? queueCosts(owned, hq, tax) : new Map();
    claimStatus.textContent = owned.size === 0 ? 'No territories in your claim. The base queue cost is free.' :
      hq === null ? 'Set an HQ in Cards or Map to estimate your queue costs.' : `From ${hq} · ${owned.size} owned`;
    for (const {memberPrices, range, total, queueStatus} of areas) {
      const prices = [];
      let ownedCount = 0;
      for (const [name, price] of memberPrices) {
        if (owned.has(name)) {
          ownedCount++;
          price.textContent = 'Already owned';
        } else if (costs.has(name)) {
          const cost = costs.get(name);
          prices.push(cost);
          price.textContent = `${emeralds.format(cost)} emeralds`;
        } else {
          price.textContent = !validTax ? 'Enter a valid tax rate' : hq === null ? 'HQ needed' : 'No route';
        }
      }
      const targets = memberPrices.size - ownedCount;
      if (prices.length > 0) {
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        range.textContent = min === max ? emeralds.format(min) : `${compact.format(min)}–${compact.format(max)}`;
        if (min !== max && compact.format(min) === compact.format(max)) {
          range.textContent = `${emeralds.format(min)}–${emeralds.format(max)}`;
        }
      } else {
        range.textContent = '—';
      }
      total.textContent = prices.length > 0 || targets === 0 ? emeralds.format(prices.reduce((sum, cost) => sum + cost, 0)) : '—';
      queueStatus.textContent = !validTax ? 'Enter a tax rate from 0 to 100%.' : targets === 0 ? 'All territories owned' :
        prices.length === targets ? `${prices.length} to queue` : `${prices.length} of ${targets} targets have a route`;
    }
  }

  taxInput.addEventListener('input', render);
  return render;
}
