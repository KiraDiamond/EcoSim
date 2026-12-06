import upgradeData from '../data/upgrades.json' with {type: 'json'};
import {upgradeCostFor} from './territory.js?v=loadouts';
import {createUpgradeGrid} from './upgrade-grid.js';

const storageKey = 'territoryLoadouts';
const slotCount = 14;
const upgrades = Object.entries(upgradeData);
const resources = ['emeralds', 'ore', 'wood', 'fish', 'crops'];

function costSummary(levels) {
  return 'Hourly cost · ' + resources.map(resource =>
    `${upgradeCostFor(levels, resource).toLocaleString()} ${resource}`).join(' · ');
}

export function initLoadouts({getSelected, startPicking, applyUpgrades}) {
  const dialog = document.querySelector('#loadouts');
  const find = id => dialog.querySelector('#' + id);
  const library = find('loadoutLibrary');
  const slots = find('loadoutSlots');
  const editor = find('loadoutEditor');
  const name = find('loadoutName');
  const notes = find('loadoutNotes');
  const status = find('loadoutStatus');
  const copyButton = find('copyTerritoryLoadout');
  const applyBar = document.querySelector('#loadoutApplyBar');
  const activeName = document.querySelector('#activeLoadoutName');
  const selectionCount = document.querySelector('#loadoutSelectionCount');
  const applyButton = document.querySelector('#applyLoadout');
  const appliedStatus = document.querySelector('#loadoutApplied');
  const openButton = document.querySelector('#openLoadouts');
  let loadouts = [];
  let editingIndex = -1;
  let activeLoadout = null;
  const draftCost = find('loadoutDraftCost');
  const grid = createUpgradeGrid(find('loadoutLevels'), () => {
    draftCost.textContent = costSummary(grid.getLevels());
  });

  function updateSelection(count) {
    if (!activeLoadout) return;
    selectionCount.textContent = count
      ? `${count} ${count === 1 ? 'territory' : 'territories'} selected`
      : 'Select territories on your claim.';
    applyButton.disabled = count === 0;
  }

  function cancel() {
    activeLoadout = null;
    applyBar.hidden = true;
  }

  function useLoadout(loadout) {
    activeLoadout = loadout;
    activeName.textContent = loadout.name;
    dialog.close();
    startPicking();
    applyBar.hidden = false;
    document.querySelector('#cancelLoadoutApply').focus();
  }

  function deleteLoadout(index) {
    const {name: title} = loadouts[index];
    if (!confirm(`Delete “${title}”?`)) return;
    const next = [...loadouts];
    next[index] = null;
    if (saveLibrary(next)) {
      showLibrary(index);
      status.textContent = `Deleted “${title}”.`;
    }
  }

  function createSlot(index) {
    const loadout = loadouts[index];
    const slot = document.createElement('li');
    const paper = document.createElement('button');
    paper.type = 'button';
    paper.className = 'loadout-paper';
    const icon = document.createElement('span');
    icon.className = loadout ? 'paper-icon' : 'empty-paper';
    icon.setAttribute('aria-hidden', 'true');
    paper.append(icon);
    slot.append(paper);

    if (!loadout) {
      paper.setAttribute('aria-label', `Create loadout in slot ${index + 1}`);
      paper.title = 'New loadout';
      paper.addEventListener('click', () => openEditor(index));
      return slot;
    }

    const title = document.createElement('span');
    title.className = 'loadout-paper-name';
    title.textContent = loadout.name;
    paper.append(title);
    paper.setAttribute('aria-label', `Use ${loadout.name}`);
    paper.title = [loadout.name, loadout.description, costSummary(loadout.upgrades)].filter(Boolean).join('\n');
    paper.addEventListener('click', () => useLoadout(loadout));
    paper.addEventListener('contextmenu', event => {
      event.preventDefault();
      openEditor(index, loadout);
    });
    paper.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || !event.shiftKey) return;
      event.preventDefault();
      openEditor(index, loadout);
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'delete-loadout';
    remove.textContent = '×';
    remove.title = `Delete ${loadout.name}`;
    remove.setAttribute('aria-label', remove.title);
    remove.addEventListener('click', () => deleteLoadout(index));
    slot.append(remove);
    return slot;
  }

  function showLibrary(index) {
    editor.hidden = true;
    library.hidden = false;
    slots.replaceChildren(...Array.from({length: slotCount}, (_, position) => createSlot(position)));
    if (index !== undefined) slots.children[index].firstElementChild.focus();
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
    copyButton.hidden = Boolean(loadout.name) || getSelected().length !== 1;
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

  openButton.addEventListener('click', () => {
    cancel();
    status.textContent = '';
    appliedStatus.textContent = '';
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      loadouts = saved.map(loadout => typeof loadout?.name === 'string' && loadout.name.trim() ? ({
        name: loadout.name,
        description: typeof loadout.description === 'string' ? loadout.description : '',
        upgrades: Object.fromEntries(upgrades.map(([key, upgrade]) => {
          const level = loadout.upgrades?.[key];
          return [key, Number.isInteger(level) && level >= 0 && level < upgrade.effects.length ? level : 0];
        })),
      }) : null);
    } catch (error) {
      loadouts = [];
      status.textContent = 'Saved loadouts could not be read.';
      console.error(error);
    }
    showLibrary();
    dialog.showModal();
    slots.firstElementChild.firstElementChild.focus();
  });

  find('closeLoadouts').addEventListener('click', () => dialog.close());
  copyButton.addEventListener('click', () => {
    const [territory] = getSelected();
    if (!territory) return;
    if (!name.value.trim()) name.value = territory.name;
    grid.setLevels(territory.upgrades);
    draftCost.textContent = costSummary(grid.getLevels());
  });
  find('cancelLoadoutEdit').addEventListener('click', () => {
    status.textContent = '';
    showLibrary(editingIndex);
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
    next[editingIndex] = {name: title, description: notes.value.trim(), upgrades: grid.getLevels()};
    if (saveLibrary(next)) {
      showLibrary(editingIndex);
      status.textContent = `Saved “${title}”.`;
    }
  });

  document.querySelector('#cancelLoadoutApply').addEventListener('click', () => {
    cancel();
    openButton.focus();
  });
  applyButton.addEventListener('click', () => {
    const loadout = activeLoadout;
    const targets = getSelected();
    if (!loadout || !targets.length) return;
    applyUpgrades(targets, loadout.upgrades);
    cancel();
    appliedStatus.textContent = `Applied “${loadout.name}” to ${targets.length} ${targets.length === 1 ? 'territory' : 'territories'}.`;
    openButton.focus();
  });
  return {updateSelection, cancel, isActive: () => activeLoadout !== null};
}
