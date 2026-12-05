import {packSetup, unpackSetup} from './share-format.js';

const SHARE_VERSION = '2.';
const MAX_ENCODED_LENGTH = 128_000;
const MAX_SETUP_LENGTH = 512_000;

export async function encodeSharedSetup(setup) {
  const json = new Blob([JSON.stringify(packSetup(setup))]);
  const compressed = json.stream().pipeThrough(new CompressionStream('deflate'));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  const base64 = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
  return SHARE_VERSION + base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function decodeSharedSetup(encoded) {
  const version = encoded.slice(0, 2);
  const payload = encoded.slice(2);
  if ((version !== '1.' && version !== SHARE_VERSION) || payload.length > MAX_ENCODED_LENGTH || !/^[A-Za-z0-9_-]+$/.test(payload)) {
    throw new Error('Invalid shared setup link');
  }
  const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  const reader = new Blob([bytes]).stream()
      .pipeThrough(new DecompressionStream('deflate'))
      .pipeThrough(new TextDecoderStream('utf-8', {fatal: true})).getReader();
  let json = '';
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    if (json.length + value.length > MAX_SETUP_LENGTH) {
      await reader.cancel();
      throw new Error('Shared setup is too large');
    }
    json += value;
  }
  const setup = JSON.parse(json);
  return validateSharedSetup(version === SHARE_VERSION ? unpackSetup(setup) : setup);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNumberRecord(value) {
  return isRecord(value) && Object.values(value).every(Number.isFinite);
}

export function validateSharedSetup(setup) {
  if (!isRecord(setup) || !isRecord(setup.territories) ||
      (setup.hq != null && typeof setup.hq !== 'string') ||
      (setup.tributes != null && !isNumberRecord(setup.tributes)) ||
      !Object.values(setup.territories).every(territory => isRecord(territory) &&
        (territory.treasury == null || Number.isFinite(territory.treasury)) &&
        (territory.upgrades == null || isNumberRecord(territory.upgrades)))) {
    throw new Error('Invalid shared setup');
  }
  return setup;
}
