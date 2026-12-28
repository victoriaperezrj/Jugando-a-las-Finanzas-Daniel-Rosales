import test from 'node:test';
import assert from 'node:assert/strict';
import { calc, bases, nextIndex, startIndex, hourAt, modulePrize, DEFAULT_CONFIG } from '../public/calc.js';

const cfg = (x = {}) => ({ ...structuredClone(DEFAULT_CONFIG), ...x });
const ev = (type, amount, date, qty = 1) => ({ type, amount, date, qty });

test('sin movimientos, cada mes recibe la base', () => {
  assert.deepEqual(calc(cfg(), {}).rows.map((r) => r.t), Array(12).fill(50000));
});

test('lo de enero se liquida en febrero', () => {
  const r = calc(cfg(), { events: [ev('premio', 5000, '2027-01-31', 2), ev('costo', 3000, '2027-01-01')] }).rows;
  assert.equal(r[0].t, 50000);
  assert.equal(r[1].t, 57000);
  assert.equal(r[2].t, 50000);
});

test('un mes en rojo no transfiere y la deuda pasa al siguiente', () => {
  const r = calc(cfg(), { events: [ev('costo', 20000, '2027-01-10', 3)] }).rows;
  assert.equal(r[1].t, 0);
  assert.equal(r[1].next, -10000);
  assert.equal(r[2].t, 40000);
});

test('el IPC de diciembre ajusta febrero y se acumula', () => {
  const c = cfg({ ipc: { '2026-12': 2, '2027-01': 1 } });
  assert.deepEqual(bases(c).slice(0, 4).map((x) => x.b), [50000, 51000, 51510, 51510]);
  assert.equal(hourAt(c, 1), 5712);
});

test('un movimiento tardío no reescribe una transferencia hecha: la diferencia va a la siguiente', () => {
  const payments = [{ month: 1, amount: 50000, base: 50000 }];
  const r = calc(cfg(), { events: [ev('premio', 10000, '2027-01-20')], payments }).rows;
  assert.equal(r[1].t, 50000);
  assert.equal(r[2].carry, 10000);
  assert.equal(r[2].t, 60000);
});

test('cambiar la base no genera retroactivos sobre meses ya pagados', () => {
  const payments = [{ month: 0, amount: 50000, base: 50000 }];
  const r = calc(cfg({ base: 60000 }), { payments }).rows;
  assert.equal(r[0].t, 50000);
  assert.equal(r[1].t, 60000);
});

test('el premio de un módulo empieza en la transferencia siguiente', () => {
  assert.equal(startIndex('2026-12-28'), 0);
  assert.equal(startIndex('2027-03-10'), 3);
  const r = calc(cfg(), { modules: [{ date: '2027-03-10', prize: 2000 }] }).rows;
  assert.equal(r[2].t, 50000);
  assert.equal(r[3].t, 52000);
  assert.equal(r[11].t, 52000);
});

test('premio por defecto según nivel, y se puede poner en cero', () => {
  assert.equal(modulePrize(cfg(), 'm3'), 6000);
  assert.equal(modulePrize(cfg({ mods: { m3: 0 } }), 'm3'), 0);
});

test('próxima transferencia según la fecha y lo ya pagado', () => {
  assert.equal(nextIndex(cfg(), '2026-12-28'), 0);
  assert.equal(nextIndex(cfg(), '2027-01-05'), 0);
  assert.equal(nextIndex(cfg(), '2027-01-05', [0]), 1);
  assert.equal(nextIndex(cfg(), '2027-01-06'), 1);
  assert.equal(nextIndex(cfg(), '2027-12-06'), 12);
  assert.equal(nextIndex(cfg(), '2028-01-01'), 12);
});
