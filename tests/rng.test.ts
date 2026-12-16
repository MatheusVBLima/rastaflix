import { test } from "node:test";
import assert from "node:assert/strict";
import { createSeededRandom } from "@/lib/games/ilha-do-avo/rng";

test("a mesma semente gera a mesma sequência", () => {
  const a = createSeededRandom(123456);
  const b = createSeededRandom(123456);
  for (let i = 0; i < 50; i++) assert.equal(a.next(), b.next());
});

test("retomar pelo estado salvo continua a sequência do mesmo ponto", () => {
  const original = createSeededRandom(4_294_967_295);
  for (let i = 0; i < 137; i++) original.next();
  const resumed = createSeededRandom(original.seed, original.getState());
  assert.equal(resumed.seed, original.seed);
  for (let i = 0; i < 100; i++) assert.equal(resumed.next(), original.next());
});

test("a semente cabe em 32 bits sem sinal", () => {
  const rng = createSeededRandom(-1);
  assert.equal(rng.seed, 4_294_967_295);
  assert.ok(rng.getState() >= 0 && rng.getState() <= 4_294_967_295);
});

test("int respeita os limites", () => {
  const rng = createSeededRandom(99);
  for (let i = 0; i < 500; i++) {
    const n = rng.int(3, 7);
    assert.ok(Number.isInteger(n) && n >= 3 && n <= 7);
  }
});
