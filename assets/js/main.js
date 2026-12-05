import territoryData from '../data/territories.json' with {type: 'json'};
import claimPresets from '../data/claim-presets.json?v=sky-variants' with {type: 'json'};
import upgradeData from '../data/upgrades.json' with {type: 'json'};
import {baseTreasuryFor, Territory} from './territory.js';
import * as tooltips from './tooltips.js';
import * as map from './map.js';
import {encodeSharedSetup, decodeSharedSetup, validateSharedSetup} from './share.js?v=2';
import {createFfaView} from './ffa.js';

const LEGACY_SHARE_URL = 'https://script.google.com/macros/s/AKfycbxChZAQ2rNlbmSXK2JONfbWGLN_F97T7VWs9rSgHnozfHQOb2SUrM1qxzj7iSHuIST_/exec';

let apiData = {};
const guilds = [];
fetch('https://wynnmap.zatzou.com/api/v3/terr/state', {signal: AbortSignal.timeout(5000)})
    .then(response => {
      if (!response.ok) {
        throw new Error(`Response status: ${response.status}`);
      }
      return response.json();
    })
    .then(json => {
      apiData = json['terrs'];
      const guildNames = Object.values(apiData)
          .filter(territory => territory['guild']['uuid'] !== null)
          .map(territory => `${territory['guild']['name']} [${territory['guild']['prefix']}]`);
      guilds.push(...new Set(guildNames));
      guilds.sort();
      document.querySelector('#loadTerritories').disabled = false;
      document.querySelector('#loadTreasury').disabled = false;
    })
    .catch(error => console.error('Live territory data could not be loaded', error));

function currentBaseTreasury(territoryName) {
  return baseTreasuryFor(apiData[territoryName]?.['acquired'] ?? null);
}

const availableTerritories = Object.keys(territoryData);
let hq = null;
const hqDistances = {};
const territories = {};
const tributes = {'emeralds': 0, 'ore': 0, 'wood': 0, 'fish': 0, 'crops': 0};
const selection = new Set();
const ffaView = document.querySelector('#ffa');
const refreshFfa = createFfaView(ffaView, () => ({owned: new Set(Object.keys(territories)), hq}));
const territorySearch = document.querySelector('#territorySearch');
const searchModeButton = document.querySelector('#territorySearchMode');
const searchStatus = document.querySelector('#territorySearchStatus');
const searchModes = [
  {label: 'name', placeholder: 'Search territory names',
    matches: (territory, query) => territory.name.toLowerCase().includes(query)},
  {label: 'buff', placeholder: 'Search active buffs',
    matches: (territory, query) => Object.entries(territory.upgrades).some(([key, level]) =>
      level > 0 && upgradeData[key].name.toLowerCase().includes(query))},
  {label: 'resource', placeholder: 'Search produced resources',
    matches: (territory, query) => Object.entries(territory.production).some(([resource, amount]) =>
      amount > 0 && resource.includes(query))},
];
let searchMode = 0;
let searchMatches = null;

territorySearch.addEventListener('input', updateTerritorySearch);
territorySearch.addEventListener('dblclick', changeSearchMode);
searchModeButton.addEventListener('click', changeSearchMode);

loadSavedData();

function loadSavedData() {
  try {
    loadFromLocalStorage();
  } catch (error) {
    console.error(error);
    alert('Your saved data could not be loaded completely.');
  }
}

createInputMenu('#loadTerritories', '#loadTerritoriesResults', guilds, guild => {
  const guildPrefix = guild.split('[').at(-1).split(']')[0];
  const territoryNames = Object.entries(apiData)
      .filter(([name, territory]) => territory['guild']['prefix'] === guildPrefix && name in territoryData &&
          !(name in territories))
      .sort(([, first], [, second]) => second['hq'] - first['hq'])
      .map(([name]) => name);
  addTerritories(territoryNames);
  return `Added ${territoryNames.length}!`;
});

createInputMenu('#addTerritory', '#addTerritoryResults', availableTerritories, territoryName => {
  addTerritories([territoryName]);
  return 'Added!';
});

const claimPresetsDialog = document.querySelector('#claimPresets');
const claimPresetForm = document.querySelector('#claimPresetForm');
const claimPresetOptions = document.querySelector('#claimPresetOptions');
const confirmClaimPreset = document.querySelector('#confirmClaimPreset');
const claimPresetStatus = document.querySelector('#claimPresetStatus');
const claimPresetWarning = document.querySelector('#claimPresetWarning');
for (const name of Object.keys(claimPresets)) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'claim';
  input.value = name;
  label.append(input, name);
  claimPresetOptions.appendChild(label);
}
const {claim: presetClaim, treasury: presetTreasury} = claimPresetForm.elements;
document.querySelector('#openClaimPresets').addEventListener('click', () => {
  claimPresetForm.reset();
  confirmClaimPreset.disabled = true;
  claimPresetWarning.hidden = !Object.values(territories).some(territory =>
    Object.values(territory.upgrades).some(level => level > 0) ||
    territory.baseTreasury !== currentBaseTreasury(territory.name));
  claimPresetsDialog.showModal();
});
claimPresetForm.addEventListener('change', () => {
  confirmClaimPreset.disabled = presetClaim.value === '' || presetTreasury.value === '';
});
document.querySelector('#cancelClaimPreset').addEventListener('click', () => claimPresetsDialog.close());
confirmClaimPreset.addEventListener('click', () => {
  applyClaimPreset(presetClaim.value, Number(presetTreasury.value));
  claimPresetsDialog.close();
});

function applyClaimPreset(presetName, treasury) {
  const {include = [], territories: presetTerritories = []} = claimPresets[presetName];
  const names = [...new Set([...include.flatMap(name => claimPresets[name].territories), ...presetTerritories])];
  territorySearch.value = '';
  fromJSON({
    hq: names[0],
    territories: Object.fromEntries(names.map(name => [name, {treasury}])),
  });
  setView('cards');
  window.scrollTo(0, 0);
  claimPresetStatus.textContent = `Loaded ${names.length} territories`;
}

function addTerritories(territoryNames) {
  for (const territoryName of territoryNames) {
    addTerritory(territoryName);
  }
  tooltips.sortTerritories();
  updateTotal();
  updateLocalStorage();
}

function updateTotal() {
  tooltips.updateTotal(territories, tributes);
  updateTerritorySearch();
  if (!ffaView.hidden) refreshFfa();
}

function changeSearchMode() {
  searchMode = (searchMode + 1) % searchModes.length;
  const {label, placeholder} = searchModes[searchMode];
  searchModeButton.textContent = `Search by ${label}`;
  territorySearch.placeholder = placeholder;
  territorySearch.setAttribute('aria-label', placeholder);
  territorySearch.focus();
  territorySearch.select();
  updateTerritorySearch();
}

function matchesTerritorySearch(name) {
  return searchMatches === null || searchMatches.has(name);
}

function updateTerritorySearch() {
  const query = territorySearch.value.trim().toLowerCase();
  const matches = searchModes[searchMode].matches;
  searchMatches = query === '' ? null : new Set(Object.values(territories)
      .filter(territory => matches(territory, query)).map(territory => territory.name));
  for (const card of document.querySelectorAll('#cards [data-name]')) {
    card.hidden = !matchesTerritorySearch(card.dataset.name);
  }
  if (searchMatches === null) {
    searchStatus.textContent = '';
  } else {
    const count = searchMatches.size;
    searchStatus.textContent = count === 0 ? 'No matching territories' : `${count} of ${Object.keys(territories).length} territories`;
  }
  const previousSize = selection.size;
  for (const name of selection) {
    if (!matchesTerritorySearch(name)) {
      selection.delete(name);
    }
  }
  if (selection.size !== previousSize) {
    renderSelection();
  }
  map.refresh();
}

function createInputMenu(inputTag, resultListTag, items, callback) {
  const input = document.querySelector(inputTag);
  const resultList = document.querySelector(resultListTag);

  function updateChoices() {
    const choices = createMatchingList(items, input.value);
    resultList.replaceChildren(...choices);
    input.className = choices.length > 0 ? 'active' : '';
  }

  input.addEventListener('click', updateChoices);
  input.addEventListener('input', updateChoices);
  resultList.addEventListener('click', event => {
    if (event.target.tagName.toLowerCase() === 'li') {
      resultList.replaceChildren();
      input.className = 'success';
      input.disabled = true;
      input.value = callback(event.target.innerText);
      setTimeout(() => {
        input.className = '';
        input.disabled = false;
        input.value = '';
      }, 1200);
    }
  });
  input.addEventListener('focusout', event => {
    if (resultList.matches(':hover')) {
      input.focus();
    } else {
      event.target.value = '';
      input.classList.remove('active');
      resultList.innerHTML = '';
    }
  });
}

function createMatchingList(items, input) {
  let amount = 0;
  const addedItems = [];
  const lines = [];
  const escapedInput = input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const regExp of [new RegExp(`^${escapedInput}`, 'i'), new RegExp(escapedInput, 'i')]) {
    for (const item of items) {
      if (item.match(regExp) && !addedItems.includes(item)) {
        if (amount++ >= 12) {
          const span = document.createElement('span');
          span.innerText = '...';
          lines.push(span);
          return lines;
        }
        const listItem = document.createElement('li');
        listItem.innerText = item;
        lines.push(listItem);
        addedItems.push(item);
      }
    }
  }
  return lines;
}

function addTerritory(territoryName, baseTreasury = null) {
  availableTerritories.splice(availableTerritories.indexOf(territoryName), 1);
  territories[territoryName] = new Territory(territoryName,
      territoryData[territoryName].connections.filter(conn => conn in territories).length,
      territoryData[territoryName]['resources'],
      hqDistances[territoryName], baseTreasury ?? currentBaseTreasury(territoryName));
  const territoryBox = tooltips.addTerritory(territories[territoryName]);
  territoryBox.addEventListener('click', () => toggleSelected(territoryName));
  territoryBox.addEventListener('dblclick', () => editTerritory(territoryName));
  if (hq === null) {
    setHq(territoryName);
  } else if (hqDistances[territoryName] <= 3) {
    updateHqBonus();
  }
  for (const connection of territoryData[territoryName].connections) {
    if (connection in territories) {
      territories[connection].connections++;
      tooltips.updateTerritoryStats(territories[connection]);
    }
  }
}

const openEditModal = createModal('.modal-edit', () => {
  for (const territory of getSelected()) {
    tooltips.updateTerritory(territory);
  }
  tooltips.sortTerritories();
  updateTotal();
  updateLocalStorage();
  setTimeout(clearSelection, 200);
});

function editTerritory(territoryName) {
  selection.add(territoryName);
  renderSelection();
  editTerritories();
}

function editTerritories() {
  const selectedTerritories = getSelected();
  const upgradeSpans = document.querySelectorAll('.modal .upgrades li > span');
  const upgradeTooltips = document.querySelectorAll('.modal .upgrades .tooltip');
  for (const [index, upgrade] of Object.keys(upgradeData).entries()) {
    const level = Math.min(...selectedTerritories.map(territory => territory.upgrades[upgrade]));
    upgradeSpans[index].innerText = level;
    tooltips.updateUpgrade(upgradeTooltips[index], upgrade, level);
  }
  openEditModal();
}

document.querySelector('#editTerrs').addEventListener('click', editTerritories);

for (const item of document.querySelectorAll('.modal .upgrades li')) {
  const tooltip = document.createElement('div');
  tooltip.className = 'tooltip';
  item.appendChild(tooltip);
  item.addEventListener('contextmenu', event => event.preventDefault());
  item.addEventListener('mousedown', event => {
    const [image, span] = event.currentTarget.childNodes;
    const upgrade = Object.keys(upgradeData).find(key => upgradeData[key]['name'] === image.alt);
    const step = event.shiftKey ? 3 : 1;
    let upgradeValue = +span.innerText;
    if (event.button === 0) {
      upgradeValue = Math.min(upgradeValue + step, upgradeData[upgrade]['effects'].length - 1);
    } else if (event.button === 2) {
      upgradeValue = Math.max(upgradeValue - step, 0);
    }
    span.innerText = upgradeValue;
    tooltips.updateUpgrade(item.querySelector('.tooltip'), upgrade, upgradeValue);
    for (const territory of getSelected()) {
      territory.upgrades[upgrade] = upgradeValue;
      territory.update();
    }
  });
}

function createModal(modalWrapperTag, callbackOnClose = () => void 0) {
  const modal = document.querySelector(modalWrapperTag);

  modal.querySelector('.close').addEventListener('click', exitModal);
  modal.addEventListener('click', event => {
    if (event.target === modal) {
      exitModal();
    }
  });

  function exitModal() {
    modal.classList.add('fade-out');
    setTimeout(() => {
      modal.style.display = 'none';
      modal.classList.remove('fade-out');
    }, 350);
    callbackOnClose();
  }

  return () => {
    modal.style.display = 'block';
    modal.classList.add('fade-in');
  };
}

document.querySelector('#resetTerrs').addEventListener('click', () => {
  if (!confirm('Warning!\nThis will reset the upgrades for all selected territories.')) {
    return;
  }
  for (const territory of getSelected()) {
    for (const upgrade of Object.keys(territory.upgrades)) {
      territory.upgrades[upgrade] = 0;
    }
    territory.update();
    tooltips.updateTerritory(territory);
  }
  tooltips.sortTerritories();
  updateTotal();
  updateLocalStorage();
  clearSelection();
});

document.querySelector('#removeTerrs').addEventListener('click', () => {
  if (!confirm('Warning!\nThis will remove all selected territories.')) {
    return;
  }
  let hqRemoved = false;
  for (const territoryName of selection) {
    delete territories[territoryName];
    tooltips.removeTerritory(territoryName);
    availableTerritories.push(territoryName);
    if (territoryName === hq) {
      hqRemoved = true;
    }
    for (const connection of territoryData[territoryName].connections) {
      if (connection in territories) {
        territories[connection].connections--;
        tooltips.updateTerritoryStats(territories[connection]);
      }
    }
  }
  availableTerritories.sort();
  if (hqRemoved) {
    if (Object.keys(territories).length > 0) {
      setHq(Object.keys(territories)[0]);
    } else {
      setHq(null);
    }
  } else if (hq !== null) {
    updateHqBonus();
  }
  selection.clear();
  renderSelection();
  updateTotal();
  updateLocalStorage();
});

const openTributeModal = createModal('.modal-tributes', () => {
  for (const resource of Object.keys(tributes)) {
    tributes[resource] = +document.querySelector(`#${resource}Tributes`).value;
  }
  localStorage.setItem('tributes', JSON.stringify(tributes));
  updateTotal();
});
document.querySelector('#tributes').addEventListener('click', openTributeModal);

document.querySelector('#setHq').addEventListener('click', () => {
  setHq([...selection][0]);
  clearSelection();
});

function setHq(territoryName) {
  if (hq in territories) {
    territories[hq].hqBonus = 1;
  }
  if (territoryName == null) {
    hq = null;
    for (const key of Object.keys(hqDistances)) {
      delete hqDistances[key];
    }
    localStorage.removeItem('hq');
    return;
  }
  hq = territoryName;
  localStorage.setItem('hq', hq);
  updateHqDistances();
  for (const territory of Object.values(territories)) {
    territory.distanceToHq = hqDistances[territory.name];
    territory.updateTreasury();
    territory.updateProduction();
  }
  updateHqBonus();
  for (const territory of Object.values(territories)) {
    tooltips.updateTerritoryProduction(territory);
    tooltips.updateTerritoryStats(territory);
  }
  tooltips.sortTerritories();
  updateTotal();
}

// HQ stats are multiplied by (1.5 + 0.25 * externals), externals being owned territories within 3 connections
function updateHqBonus() {
  const externals = Object.values(territories)
      .filter(territory => territory.distanceToHq > 0 && territory.distanceToHq <= 3).length;
  territories[hq].hqBonus = 1.5 + 0.25 * externals;
  tooltips.updateTerritoryStats(territories[hq]);
}

function updateHqDistances() {
  for (const key of Object.keys(hqDistances)) {
    delete hqDistances[key];
  }
  const queue = [hq];
  hqDistances[hq] = 0;
  while (queue.length > 0) {
    const currentTerritory = queue.shift();
    for (const connection of territoryData[currentTerritory].connections) {
      if (!(connection in hqDistances)) {
        queue.push(connection);
        hqDistances[connection] = hqDistances[currentTerritory] + 1;
      }
    }
  }
}

function setStorages() {
  for (const territory of getSelected()) {
    const isHq = territory.name === hq;
    if (!isHq) {
      territory.upgrades.emeraldStorage = 0;
      territory.upgrades.resourceStorage = 0;
    }
    const minEms = Math.round((territory.costs.emeralds + territory.production.emeralds) / 60);
    const minRes = Math.max(...['ore', 'wood', 'fish', 'crops']
        .map(res => Math.round((territory.costs[res] + territory.production[res]) / 60)));
    while ((isHq ? 5000 : 3000) * upgradeData.emeraldStorage.effects[territory.upgrades.emeraldStorage] < minEms) {
      territory.upgrades.emeraldStorage++;
    }
    while ((isHq ? 1500 : 300) * upgradeData.resourceStorage.effects[territory.upgrades.resourceStorage] < minRes) {
      territory.upgrades.resourceStorage++;
    }
    tooltips.updateTerritory(territory);
  }
  tooltips.sortTerritories();
  updateTotal();
  updateLocalStorage();
  clearSelection();
}
document.querySelector('#setStorages').addEventListener('click', setStorages);

document.querySelector('#loadTreasury').addEventListener('click', event => {
  setTreasury(territories);
  event.target.classList.add('success');
  event.target.disabled = true;
  event.target.innerText = 'Treasury loaded!';
  setTimeout(() => {
    event.target.classList.remove('success');
    event.target.disabled = false;
    event.target.innerText = 'Load from Wynn';
  }, 800);
});
createTreasuryMenu('#globalTreasury', '#globalTreasuryOptions', treasuryValue => {
  setTreasury(territories, treasuryValue);
});
createTreasuryMenu('#selectedTreasury', '#selectedTreasuryOptions', treasuryValue => {
  setTreasury(getSelected(), treasuryValue);
});

function createTreasuryMenu(buttonTag, optionListTag, callback) {
  const button = document.querySelector(buttonTag);
  const optionList = document.querySelector(optionListTag);
  button.addEventListener('click', () => button.classList.toggle('active'));
  optionList.addEventListener('click', event => {
    if (event.target.tagName.toLowerCase() === 'li') {
      callback(Number(event.target.getAttribute('data-value')));
      button.classList.add(event.target.className);
      setTimeout(() => {
        button.classList.remove(event.target.className);
      }, 700);
    }
  });
}

function setTreasury(items, value = null) {
  for (const territory of Object.values(items)) {
    territory.setBaseTreasury(value ?? currentBaseTreasury(territory.name));
    territory.updateProduction();
    tooltips.updateTerritoryProduction(territory);
  }
  updateTotal();
  updateLocalStorage();
}

document.addEventListener('click', event => {
  for (const element of document.querySelectorAll('.active')) {
    if (event.target !== element) {
      element.classList.remove('active');
    }
  }
});

document.querySelector('#selectAll').addEventListener('click', () => {
  for (const name of searchMatches ?? Object.keys(territories)) {
    selection.add(name);
  }
  renderSelection();
});

document.querySelector('#selectNone').addEventListener('click', clearSelection);

function getSelected() {
  return [...selection].map(territoryName => territories[territoryName]);
}

function toggleSelected(territoryName) {
  if (!selection.delete(territoryName)) {
    selection.add(territoryName);
  }
  renderSelection();
}

function clearSelection() {
  selection.clear();
  map.clearPicked();
  renderSelection();
}

function renderSelection() {
  for (const card of document.querySelectorAll('#cards .tooltip:not(.total)')) {
    card.classList.toggle('selected', selection.has(card.getAttribute('data-name')));
  }
  map.refresh();
  const amount = selection.size;
  for (const element of document.querySelectorAll('[data-value=selection]')) {
    element.innerText = amount > 0 ? `(${amount})` : '';
  }
  document.querySelector('#editTerrs').disabled = amount === 0;
  document.querySelector('#resetTerrs').disabled = amount === 0;
  document.querySelector('#removeTerrs').disabled = amount === 0;
  document.querySelector('#setHq').disabled = amount !== 1;
  document.querySelector('#setStorages').disabled = amount === 0;
  document.querySelector('#selectedTreasury').disabled = amount === 0;
}

document.querySelector('#export').addEventListener('click', () => {
  const anchorElement = document.createElement('a');
  anchorElement.download = 'Economy.json';
  anchorElement.href = 'data:attachment/text,' + encodeURI(JSON.stringify(toJSON()));
  anchorElement.click();
});

function createTerritorySaveObject() {
  const territorySaveObject = {};
  for (const territory of Object.values(territories)) {
    territorySaveObject[territory.name] = {
      treasury: Math.round(territory.baseTreasury * 100) / 100,
      upgrades: Object.entries(territory.upgrades).filter(([, value]) => value > 0)
          .reduce((object, [name, value]) => ({...object, [name]: value}), {}),
    };
  }
  return territorySaveObject;
}

function updateLocalStorage() {
  localStorage.setItem('territories', JSON.stringify(createTerritorySaveObject()));
}

function loadFromLocalStorage() {
  const savedHq = localStorage.getItem('hq');
  const savedTerritories = localStorage.getItem('territories');
  const savedTributes = localStorage.getItem('tributes');
  fromJSON({
    hq: savedHq,
    territories: savedTerritories === null ? {} : JSON.parse(savedTerritories),
    tributes: savedTributes === null ? tributes : JSON.parse(savedTributes),
  });
}

function toJSON() {
  return {hq: hq, territories: createTerritorySaveObject(), tributes: tributes};
}

const fileInput = document.querySelector('#import-file');
document.querySelector('#import').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const reader = new FileReader();
  reader.addEventListener('load', () => {
    if (typeof reader.result === 'string') {
      try {
        fromJSON(JSON.parse(reader.result));
      } catch (error) {
        console.error(error);
        alert('The file could not be imported.');
      }
    }
  });
  reader.readAsText(fileInput.files[0]);
  fileInput.value = null;
}, false);

function fromJSON(saveObject) {
  if (saveObject === null) {
    loadFromLocalStorage();
    return;
  }
  for (const territoryName of Object.keys(territories)) {
    delete territories[territoryName];
    tooltips.removeTerritory(territoryName);
    availableTerritories.push(territoryName);
  }
  availableTerritories.sort();
  clearSelection();
  tooltips.init();
  setHq(null);
  const unknownTerritories = [];
  for (const [territoryName, savedTerritory] of Object.entries(saveObject.territories ?? {})) {
    if (!Object.hasOwn(territoryData, territoryName)) {
      unknownTerritories.push(territoryName);
      continue;
    }
    addTerritory(territoryName, savedTerritory.treasury ?? null);
    for (const [upgradeName, upgradeValue] of Object.entries(savedTerritory.upgrades ?? {})) {
      if (Object.hasOwn(upgradeData, upgradeName)) {
        const maxLevel = upgradeData[upgradeName].effects.length - 1;
        territories[territoryName].upgrades[upgradeName] = Math.max(0, Math.min(upgradeValue, maxLevel));
      }
    }
    territories[territoryName].update();
  }
  if (Object.hasOwn(territories, saveObject.hq)) {
    setHq(saveObject.hq);
  }
  Object.entries(saveObject.tributes ?? {}).forEach(([resource, amount]) => {
    if (Object.hasOwn(tributes, resource)) {
      tributes[resource] = amount;
      document.querySelector(`#${resource}Tributes`).value = amount;
    }
  });
  localStorage.setItem('tributes', JSON.stringify(tributes));
  for (const territory of Object.values(territories)) {
    tooltips.updateTerritory(territory);
  }
  tooltips.sortTerritories();
  updateTotal();
  updateLocalStorage();
  if (unknownTerritories.length > 0) {
    alert(`These territories were skipped:\n${unknownTerritories.join('\n')}`);
  }
}

const shareDialog = document.querySelector('#shareDialog');
const sharedLink = document.querySelector('#sharedLink');
const shareStatus = document.querySelector('#shareStatus');
const copyShare = document.querySelector('#copyShare');
let shareRequest = 0;

document.querySelector('#share').addEventListener('click', async () => {
  const request = ++shareRequest;
  sharedLink.value = '';
  shareStatus.textContent = '';
  copyShare.disabled = true;
  shareDialog.showModal();
  try {
    const encoded = await encodeSharedSetup(toJSON());
    if (!shareDialog.open || request !== shareRequest) return;
    const link = new URL(location.pathname, location.origin);
    link.hash = `eco=${encoded}`;
    sharedLink.value = link.href;
    copyShare.disabled = false;
    sharedLink.focus();
    sharedLink.select();
  } catch {
    if (shareDialog.open && request === shareRequest) {
      shareStatus.textContent = 'Could not create a share link. You can still export your economy as a file.';
    }
  }
});
document.querySelector('#closeShare').addEventListener('click', () => shareDialog.close());
copyShare.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(sharedLink.value);
    shareStatus.textContent = 'Link copied.';
  } catch {
    sharedLink.focus();
    sharedLink.select();
    shareStatus.textContent = 'The link is selected. Copy it from the field above.';
  }
});

const sharedSetupDialog = document.querySelector('#sharedSetupDialog');
const sharedSetupTitle = document.querySelector('#sharedSetupTitle');
const sharedSetupMessage = document.querySelector('#sharedSetupMessage');
const closeSharedSetup = document.querySelector('#closeSharedSetup');
const loadSharedSetup = document.querySelector('#loadSharedSetup');
let pendingSharedSetup = null;

closeSharedSetup.addEventListener('click', () => sharedSetupDialog.close());
sharedSetupDialog.addEventListener('close', () => { pendingSharedSetup = null; });
loadSharedSetup.addEventListener('click', () => {
  if (pendingSharedSetup === null) return;
  fromJSON(pendingSharedSetup);
  location.reload();
});

async function readLegacySharedSetup(id) {
  const url = new URL(LEGACY_SHARE_URL);
  url.searchParams.set('id', id);
  const response = await fetch(url, {signal: AbortSignal.timeout(10_000)});
  if (!response.ok) throw new Error('Could not load the legacy share');
  return validateSharedSetup(await response.json());
}

async function openSharedSetup() {
  const link = new URL(location.href);
  const encoded = new URLSearchParams(link.hash.slice(1)).get('eco');
  const legacyId = link.searchParams.get('id');
  if (encoded === null && legacyId === null) return;

  let setup = null;
  try {
    setup = encoded !== null ? await decodeSharedSetup(encoded) : await readLegacySharedSetup(legacyId);
    const names = Object.keys(setup.territories);
    if (names.length > 0 && !names.some(name => Object.hasOwn(territoryData, name))) setup = null;
  } catch {
    // Keep the current claim if the link cannot be read.
  }

  if (location.href !== link.href) return;
  if (encoded !== null) link.hash = '';
  link.searchParams.delete('id');
  history.replaceState(history.state, '', link);

  if (setup !== null && Object.keys(territories).length === 0 && Object.values(tributes).every(amount => amount === 0)) {
    if (sharedSetupDialog.open) sharedSetupDialog.close();
    territorySearch.value = '';
    fromJSON(setup);
    return;
  }

  pendingSharedSetup = setup;
  sharedSetupTitle.textContent = setup === null ? 'Could not open share link' : 'Load shared economy?';
  sharedSetupMessage.textContent = setup === null ? 'This link could not be read. Your saved economy is unchanged.' :
    'Loading this link replaces the economy currently saved in this browser.';
  closeSharedSetup.textContent = setup === null ? 'Close' : 'Cancel';
  loadSharedSetup.hidden = setup === null;
  if (!sharedSetupDialog.open) sharedSetupDialog.showModal();
}

document.querySelector('#clear').addEventListener('click', () => {
  if (confirm('Warning!\nThis is going to reset everything you did on this page.')) {
    localStorage.clear();
    location.reload();
  }
});

document.querySelector('aside footer span').addEventListener('click', createModal('.modal-credit'));

const mapCallbacks = {
  getTerritory: territoryName => territories[territoryName],
  matchesTerritorySearch,
  isSelected: territoryName => selection.has(territoryName),
  getHq: () => hq,
  getHqDistance: territoryName => hq === null ? null : hqDistances[territoryName] ?? 'Not connected',
  onToggleSelect: toggleSelected,
  onEdit: editTerritory,
  onAdd: territoryName => addTerritories([territoryName]),
};

function setView(view) {
  document.body.classList.toggle('map-mode', view === 'map');
  document.body.classList.toggle('ffa-mode', view === 'ffa');
  const viewButtons = {cards: '#viewCards', map: '#viewMap', ffa: '#viewFfa'};
  for (const [name, selector] of Object.entries(viewButtons)) {
    const button = document.querySelector(selector);
    button.classList.toggle('current', name === view);
    button.setAttribute('aria-pressed', String(name === view));
  }
  ffaView.hidden = view !== 'ffa';
  localStorage.setItem('view', view);
  if (view === 'map') {
    map.initMap(document.querySelector('#map'), mapCallbacks);
  } else if (view === 'ffa') {
    refreshFfa();
  }
}

document.querySelector('#viewCards').addEventListener('click', () => setView('cards'));
document.querySelector('#viewMap').addEventListener('click', () => setView('map'));
document.querySelector('#viewFfa').addEventListener('click', () => setView('ffa'));
document.querySelector('#cards').addEventListener('click', event => {
  if (event.target.closest('.total h4')) {
    event.target.closest('.total').classList.toggle('collapsed');
  }
});
setView(localStorage.getItem('view') ?? 'cards');
window.addEventListener('hashchange', openSharedSetup);
openSharedSetup();
