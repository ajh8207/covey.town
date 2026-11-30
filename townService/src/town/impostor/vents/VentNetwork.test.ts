import { readFileSync } from 'fs';
import { resolve } from 'path';
import { ShipLayout } from '../ShipLayout';
import VentNetwork, { SKELD_VENTS, VENT_INTERACT_RANGE_PX } from './VentNetwork';

describe('VentNetwork', () => {
  const network = new VentNetwork();

  it('indexes all 14 Skeld vents with symmetric connections', () => {
    expect(SKELD_VENTS).toHaveLength(14);
    for (const vent of SKELD_VENTS) {
      expect(network.getVent(vent.id)).toEqual(vent);
      expect(vent.connectedTo.length).toBeGreaterThanOrEqual(1);
      for (const neighborID of vent.connectedTo) {
        expect(network.areConnected(vent.id, neighborID)).toBe(true);
        expect(network.areConnected(neighborID, vent.id)).toBe(true);
      }
    }
  });

  it('returns false for disconnected vents and unknown vent IDs', () => {
    expect(network.areConnected('VentElectrical', 'VentAdmin')).toBe(false);
    expect(network.areConnected('VentCafeteria', 'VentCafeteria')).toBe(false);
    expect(network.areConnected('UnknownVent', 'VentAdmin')).toBe(false);
    expect(network.getConnectedVents('UnknownVent')).toEqual([]);
  });

  it('returns connected VentNodes for a valid vent', () => {
    const connected = network.getConnectedVents('VentElectrical').map(v => v.id);
    expect(connected).toEqual(['VentSecurity', 'VentMedBay']);
  });

  it('checks interact range accurately', () => {
    const vent = network.getVent('VentCafeteria');
    if (!vent) throw new Error('Expected VentCafeteria');
    expect(network.isWithinRange({ x: vent.x, y: vent.y }, vent.id)).toBe(true);
    expect(network.isWithinRange({ x: vent.x + VENT_INTERACT_RANGE_PX, y: vent.y }, vent.id)).toBe(
      true,
    );
    expect(
      network.isWithinRange({ x: vent.x + VENT_INTERACT_RANGE_PX + 1, y: vent.y }, vent.id),
    ).toBe(false);
    expect(network.isWithinRange({ x: vent.x, y: vent.y }, 'NoSuchVent')).toBe(false);
  });

  it('loads all 14 vent coordinates from skeld.json via ShipLayout', () => {
    const skeldPath = resolve(__dirname, '../../../../../frontend/public/assets/maps/skeld.json');
    const map = JSON.parse(readFileSync(skeldPath, 'utf8'));
    const layout = ShipLayout.fromMap(map);
    expect(layout.vents).toHaveLength(14);
    const fromMap = VentNetwork.fromShipLayout(layout);
    for (const vent of SKELD_VENTS) {
      const node = fromMap.getVent(vent.id);
      expect(node).toBeDefined();
      expect(node?.x).toBe(vent.x);
      expect(node?.y).toBe(vent.y);
    }
  });

  it('keeps frontend SKELD_VENTS in sync with server SKELD_VENTS', () => {
    const fePath = resolve(
      __dirname,
      '../../../../../frontend/src/classes/impostor/VentNetwork.ts',
    );
    const feSource = readFileSync(fePath, 'utf8');
    for (const vent of SKELD_VENTS) {
      expect(feSource).toContain(`id: '${vent.id}'`);
      expect(feSource).toContain(`x: ${vent.x}`);
      expect(feSource).toContain(`y: ${vent.y}`);
      for (const neighbor of vent.connectedTo) {
        expect(feSource).toContain(`'${neighbor}'`);
      }
    }
  });
});
