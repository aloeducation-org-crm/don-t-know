/**
 * ALO BRAHMA — Module 01: Holographic Hardware Assembler (deterministic core)
 * Safety: never present guesses as verified; block dangerous wiring guidance.
 * Voltage mismatch / pin conflicts are detected from the verified DB below.
 */
export interface ComponentSpec {
  id: string; name: string; voltage: string; logicVolts: number;
  pins: string[]; notes: string; verified: boolean; source: string;
}
export const COMPONENTS: Record<string, ComponentSpec> = {
  'arduino-uno': { id: 'arduino-uno', name: 'Arduino Uno (ATmega328P)', voltage: '5V logic', logicVolts: 5, pins: ['D0–D13 (PWM D3,D5,D6,D9,D10,D11)', 'A0–A5 ADC', '5V/3.3V/GND'], notes: 'Use level shifter before 3.3V-only modules.', verified: true, source: 'Official datasheet summary' },
  esp32: { id: 'esp32', name: 'ESP32 DevKit v1', voltage: '3.3V logic ONLY', logicVolts: 3.3, pins: ['Safe GPIO 4,16,17,18,19,21,22,23,25,26,27,32,33', 'Avoid strapping 0,2,12,15'], notes: '5V on GPIO damages ESP32 — divider required on 5V echo pins.', verified: true, source: 'Official datasheet summary' },
  dht11: { id: 'dht11', name: 'DHT11', voltage: '3.3–5V', logicVolts: 5, pins: ['VCC', 'DATA (10k pull-up)', 'NC', 'GND'], notes: 'Max 1 sample/sec.', verified: true, source: 'Manufacturer datasheet summary' },
  'hc-sr04': { id: 'hc-sr04', name: 'HC-SR04 Ultrasonic', voltage: '5V supply, 5V ECHO out', logicVolts: 5, pins: ['VCC 5V', 'TRIG', 'ECHO 5V', 'GND'], notes: 'On ESP32 step ECHO down via 1k+2k divider.', verified: true, source: 'Manufacturer datasheet summary' },
  'oled-ssd1306': { id: 'oled-ssd1306', name: 'SSD1306 I2C OLED', voltage: '3.3–5V', logicVolts: 3.3, pins: ['GND', 'VCC', 'SCL', 'SDA'], notes: 'I2C addr usually 0x3C.', verified: true, source: 'Datasheet summary' },
  relay: { id: 'relay', name: '5V Relay Module', voltage: '5V coil, active LOW typical', logicVolts: 5, pins: ['VCC', 'GND', 'IN', 'COM/NO/NC isolated'], notes: 'AC mains only with enclosure, fuse, licensed supervision.', verified: true, source: 'Module manual summary' },
  servo: { id: 'servo', name: 'SG90/MG996R Servo', voltage: '5V (ext. supply for MG996R)', logicVolts: 5, pins: ['PWM signal', '5V', 'GND common'], notes: 'Common ground with MCU.', verified: true, source: 'Datasheet summary' },
  'pir-sensor': { id: 'pir-sensor', name: 'HC-SR501 PIR', voltage: '5V supply, 3.3V out', logicVolts: 3.3, pins: ['VCC 5V', 'OUT 3.3V', 'GND'], notes: '3.3V out — safe on Uno & ESP32.', verified: true, source: 'Datasheet summary' },
  'raspberry-pi4': { id: 'raspberry-pi4', name: 'Raspberry Pi 4 (SBC)', voltage: '5V USB-C supply (3A recommended), GPIO 3.3V logic', logicVolts: 3.3, pins: ['GPIO 3.3V (40-pin header)', 'I2C GPIO2 SDA/GPIO3 SCL', 'UART GPIO14/15', 'NEVER 5V on GPIO pins'], notes: 'Pi GPIO is 3.3V only — level-shift 5V sensors. Official supply 5V/3A (15W) for Pi 4.', verified: true, source: 'Raspberry Pi documentation summary' },
};

/** Typical-max current draws (mA). Labeled estimates — verify per-datasheet before safety decisions. */
export const CURRENT_MA: Record<string, { typicalMaxMa: number; note: string; verified: boolean }> = {
  dht11: { typicalMaxMa: 2.5, note: 'Measuring ~1.5-2.5 mA', verified: true },
  'hc-sr04': { typicalMaxMa: 15, note: 'Quiescent/working ~15 mA', verified: true },
  'oled-ssd1306': { typicalMaxMa: 25, note: 'Depends on pixels lit', verified: false },
  relay: { typicalMaxMa: 80, note: 'Per channel coil (5V relay ~70-80 mA)', verified: false },
  servo: { typicalMaxMa: 650, note: 'SG90 stall can exceed 650 mA — MG996R much higher; use external supply', verified: false },
  'pir-sensor': { typicalMaxMa: 65, note: 'Quiescent ~50-65 uA typical; some clones higher — verify module', verified: false },
};

export interface PowerCheck { ok: boolean; totalMa: number | null; supplyMa: number | null; headroomMa: number | null; issues: string[]; breakdown: Array<{ id: string; ma: number | null; note: string }> }
export function powerCheck(boardId: string, sensorIds: string[], supplyMa?: number): PowerCheck {
  const breakdown = sensorIds.map((id) => {
    const c = CURRENT_MA[id];
    return { id, ma: c ? c.typicalMaxMa : null, note: c ? `${c.note}${c.verified ? '' : ' (UNVERIFIED typical — check datasheet)'}` : 'Unknown component — current NOT assumed' };
  });
  const unknown = breakdown.filter((b) => b.ma === null);
  const total = unknown.length ? null : breakdown.reduce((s, b) => s + (b.ma || 0), 0) + (boardId === 'esp32' ? 240 : boardId === 'raspberry-pi4' ? 600 : boardId === 'arduino-uno' ? 45 : 0);
  const issues: string[] = [];
  if (unknown.length) issues.push(`Unknown current for: ${unknown.map((u) => u.id).join(', ')} — total cannot be verified. Do not power from board rail until datasheets checked.`);
  if (supplyMa && total !== null) {
    if (total > supplyMa) issues.push(`Estimated draw ${total} mA EXCEEDS supply budget ${supplyMa} mA — use a stronger/external supply.`);
    else issues.push(`Estimated draw ${total} mA within ${supplyMa} mA budget (headroom ${supplyMa - total} mA). Estimates only — measure before trusting.`);
  }
  if (sensorIds.includes('relay')) issues.push('Relay coils on MCU 5V rail often brown-out USB-powered boards — separate supply recommended.');
  if (sensorIds.includes('servo')) issues.push('Servo(s) present: power from external 5V supply with common GND, never from ESP32/Uno 5V pin.');
  return { ok: total !== null && (!supplyMa || total <= supplyMa), totalMa: total, supplyMa: supplyMa || null, headroomMa: supplyMa && total !== null ? supplyMa - total : null, issues, breakdown };
}

export type WiringCheck = { ok: boolean; level: 'safe' | 'warning' | 'danger'; issues: string[] };

export function checkWiring(boardId: string, sensorId: string, useDivider = false): WiringCheck {
  const board = COMPONENTS[boardId]; const sensor = COMPONENTS[sensorId];
  if (!board || !sensor) return { ok: false, level: 'danger', issues: [`Unknown component — datasheet not in verified DB. Treat as UNVERIFIED, do not wire.`] };
  const issues: string[] = []; let level: WiringCheck['level'] = 'safe';
  if (sensor.logicVolts === 5 && board.logicVolts === 3.3) {
    if (useDivider || sensorId === 'pir-sensor') { issues.push('5V-side handled: voltage divider/level-shift confirmed.'); level = 'warning'; }
    else { issues.push(`DANGER: ${sensor.name} outputs 5V logic into ${board.name} (${board.voltage}). This can damage the board. Add a 1kΩ+2kΩ divider on the signal pin first.`); level = 'danger'; }
  }
  if (sensorId === 'dht11' && boardId === 'esp32') issues.push('DHT11 DATA needs 10kΩ pull-up to 3.3V rail on ESP32.');
  if (sensorId === 'relay') issues.push('Relay coils: use separate 5V supply for multi-channel modules; never power AC mains without protection.');
  if (!board.verified || !sensor.verified) { issues.push('Component lacks verified datasheet — shown as unverified, not as fact.'); level = level === 'safe' ? 'warning' : level; }
  if (level === 'safe') issues.push('No voltage conflict detected in verified DB. Still verify pin-by-pin before powering.');
  return { ok: level !== 'danger', level, issues };
}

export function pinConflictCheck(pins: string[]): { conflicts: string[] } {
  const seen = new Map<string, number>(); const conflicts: string[] = [];
  for (const p of pins) { const k = p.trim().toLowerCase(); if (seen.has(k)) conflicts.push(`Pin '${p}' assigned twice.`); seen.set(k, (seen.get(k) || 0) + 1); }
  if (pins.some((p) => /GPIO\s*(0|2|12|15)\b/i.test(p))) conflicts.push('ESP32 strapping pin (0/2/12/15) used as data pin — boot risk.');
  return { conflicts };
}
