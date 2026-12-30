import assert from "node:assert/strict";

export function frame(fields) {
  const lines = fields.map(field => {
    if (typeof field === "number") {
      assert(Number.isInteger(field) && field >= 0 && field <= 0xffffffff);
    } else {
      assert.equal(typeof field, "string");
      assert(!/[\r\n]/.test(field) && Buffer.byteLength(field) <= 1024);
    }
    return String(field);
  });
  const result = lines.join("\n") + "\n";
  assert(Buffer.byteLength(result) <= 1024 * 1024);
  return result;
}

export function snapshot({inventory, nearbyLocs}) {
  assert(inventory.length <= 28 && nearbyLocs.length <= 4096);
  return [
    inventory.length, ...inventory.flatMap(i => [i.slot, i.name, i.count]),
    nearbyLocs.length, ...nearbyLocs.flatMap(l => [l.id, l.x, l.z, l.name, Number(l.reachable !== false)])
  ];
}
