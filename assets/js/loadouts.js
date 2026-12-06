import upgradeData from '../data/upgrades.json' with {type: 'json'};
import {upgradeCostFor} from './territory.js?v=loadouts';
import {createUpgradeGrid} from './upgrade-grid.js';

const storageKey = 'territoryLoadouts';
const upgrades = Object.entries(upgradeData);
const resources = ['emeralds', 'ore', 'wood', 'fish', 'crops'];

function costSummary(levels) {
  return 'Hourly cost · ' + resources.map(resource =>
    `${upgradeCostFor(levels, resource).toLocaleString()} ${resource}`).join(' · ');
}

export function initLoadouts(getSelected, applyUpgrades) {
  const dialog = document.querySelector('#loadouts');
  const find = id => dialog.querySelector('#' + id);
  const library = find('loadoutLibrary');
  const picker = find('savedLoadout');
  const editor = find('loadoutEditor');
  const name = find('loadoutName');
  const notes = find('loadoutNotes');
  const status = find('loadoutStatus');
  const copyButton = find('copyTerritoryLoadout');
  const editButton = find('editLoadout');
  const deleteButton = find('deleteLoadout');
  const applyButton = find('applyLoadout');
  const appliedStatus = document.querySelector('#loadoutApplied');
  let loadouts = [];
  let editingIndex = -1;
  const draftCost = find('loadoutDraftCost');
  const grid = createUpgradeGrid(find('loadoutLevels'), () => {
    draftCost.textContent = costSummary(grid.getLevels());
  });

  function refreshLibrary() {
    const loadout = loadouts[picker.selectedIndex];
    const count = getSelected().length;
    const description = find('loadoutDescription');
    description.textContent = loadout?.description ?? '';
    description.hidden = !description.textContent;
    find('loadoutCost').textContent = loadout ? costSummary(loadout.upgrades) : '';
    find('loadoutTarget').textContent = count === 0
      ? 'Select territories on the claim to apply a loadout.'
      : `Applying replaces all upgrade levels on ${count} selected ${count === 1 ? 'territory' : 'territories'}.`;
    copyButton.disabled = count !== 1;
    editButton.disabled = deleteButton.disabled = !loadout;
    applyButton.disabled = !loadout || count === 0;
  }

  function showLibrary(index) {
    editor.hidden = true;
    library.hidden = false;
    const options = loadouts.map(loadout => new Option(loadout.name));
    picker.replaceChildren(...(options.length ? options : [new Option('No saved loadouts')]));
    picker.disabled = options.length === 0;
    picker.selectedIndex = Math.max(0, index);
    refreshLibrary();
  }

  function openEditor(index, loadout = {}) {
    editingIndex = index;
    name.setCustomValidity('');
    name.value = loadout.name ?? '';
    notes.value = loadout.description ?? '';
    grid.setLevels(loadout.upgrades);
    status.textContent = '';
    library.hidden = true;
    editor.hidden = false;
    draftCost.textContent = costSummary(grid.getLevels());
    name.focus();
  }

  function saveLibrary(next) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch (error) {
      status.textContent = 'The loadout library could not be saved in this browser.';
      console.error(error);
      return false;
    }
    loadouts = next;
    return true;
  }

  document.querySelector('#openLoadouts').addEventListener('click', () => {
    status.textContent = '';
    appliedStatus.textContent = '';
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      loadouts = saved.filter(loadout => typeof loadout?.name === 'string' && loadout.name.trim()).map(loadout => ({
        name: loadout.name,
        description: typeof loadout.description === 'string' ? loadout.description : '',
        upgrades: Object.fromEntries(upgrades.map(([key, upgrade]) => {
          const level = loadout.upgrades?.[key];
          return [key, Number.isInteger(level) && level >= 0 && level < upgrade.effects.length ? level : 0];
        })),
      }));
    } catch (error) {
      loadouts = [];
      status.textContent = 'Saved loadouts could not be read.';
      console.error(error);
    }
    showLibrary(0);
    dialog.showModal();
    if (picker.disabled) find('newLoadout').focus();
  });

  picker.addEventListener('change', refreshLibrary);
  find('closeLoadouts').addEventListener('click', () => dialog.close());
  find('newLoadout').addEventListener('click', () => openEditor(-1));
  copyButton.addEventListener('click', () => {
    const [territory] = getSelected();
    openEditor(-1, {name: territory.name, upgrades: territory.upgrades});
  });
  editButton.addEventListener('click', () => openEditor(picker.selectedIndex, loadouts[picker.selectedIndex]));
  find('cancelLoadoutEdit').addEventListener('click', () => {
    status.textContent = '';
    showLibrary(picker.selectedIndex);
    (picker.disabled ? find('newLoadout') : picker).focus();
  });
  name.addEventListener('input', () => name.setCustomValidity(''));
  editor.addEventListener('submit', event => {
    event.preventDefault();
    const title = name.value.trim();
    if (!title) {
      name.setCustomValidity('Enter a loadout name.');
      name.reportValidity();
      return;
    }
    const next = [...loadouts];
    const index = editingIndex < 0 ? next.length : editingIndex;
    next[index] = {name: title, description: notes.value.trim(), upgrades: grid.getLevels()};
    if (saveLibrary(next)) {
      showLibrary(index);
      status.textContent = `Saved “${title}”.`;
      picker.focus();
    }
  });

  deleteButton.addEventListener('click', () => {
    const index = picker.selectedIndex;
    const {name: title} = loadouts[index];
    if (!confirm(`Delete “${title}”?`)) return;
    if (saveLibrary(loadouts.filter((_, position) => position !== index))) {
      showLibrary(Math.min(index, loadouts.length - 1));
      status.textContent = `Deleted “${title}”.`;
      (picker.disabled ? find('newLoadout') : picker).focus();
    }
  });

  applyButton.addEventListener('click', () => {
    const loadout = loadouts[picker.selectedIndex];
    const targets = getSelected();
    if (!loadout || !targets.length) return;
    applyUpgrades(targets, loadout.upgrades);
    dialog.close();
    appliedStatus.textContent = `Applied “${loadout.name}” to ${targets.length} ${targets.length === 1 ? 'territory' : 'territories'}.`;
  });
}
