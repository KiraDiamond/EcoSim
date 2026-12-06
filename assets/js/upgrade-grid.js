import upgradeData from '../data/upgrades.json' with {type: 'json'};
import {updateUpgrade} from './tooltips.js';

export function createUpgradeGrid(host, onChange) {
  host.append(document.querySelector('#upgradeGrid').content.cloneNode(true));
  const slots = Array.from(host.querySelectorAll('li'), item => {
    const image = item.querySelector('img');
    const level = item.querySelector('span');
    const [key, upgrade] = Object.entries(upgradeData).find(([, data]) => data.name === image.alt);
    const tooltip = document.createElement('div');
    tooltip.className = 'tooltip';
    tooltip.setAttribute('aria-hidden', 'true');
    item.append(tooltip);
    item.tabIndex = 0;
    item.setAttribute('role', 'button');

    function render(value) {
      level.textContent = value;
      item.setAttribute('aria-label', `${upgrade.name}, level ${value}`);
      updateUpgrade(tooltip, key, value);
    }

    function adjust(direction, largeStep) {
      const requested = Number(level.textContent) + direction * (largeStep ? 3 : 1);
      const value = Math.max(0, Math.min(requested, upgrade.effects.length - 1));
      render(value);
      onChange(key, value);
    }

    item.addEventListener('contextmenu', event => event.preventDefault());
    item.addEventListener('mousedown', event => {
      if (event.button === 0) adjust(1, event.shiftKey);
      if (event.button === 2) adjust(-1, event.shiftKey);
    });
    item.addEventListener('keydown', event => {
      if (!['Enter', ' ', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      adjust(event.key === 'ArrowDown' ? -1 : 1, event.shiftKey);
    });
    return {key, level, render};
  });
  return {
    setLevels: levels => {
      for (const slot of slots) slot.render(levels?.[slot.key] ?? 0);
    },
    getLevels: () => Object.fromEntries(slots.map(({key, level}) => [key, Number(level.textContent)])),
  };
}
