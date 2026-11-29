// Zincirdeki hesapların ham veriden okunması (8 bayt Anchor kimliği + alanlar). Sadece Node gerekir.
const hex = (b) => Buffer.from(b).toString("hex");

// ReviewAccount: product(32) rating(1) tags(4) commentHash(32) status(1) reason(1) createdAt(8) redactedAt(8) bump(1)
export function decodeReview(data) {
  if (data.length < 96) throw new Error("ReviewAccount data is too short: " + data.length);
  const d = Buffer.from(data);
  return {
    rating: d.readUInt8(40),
    tagsBitmask: d.readUInt32LE(41),
    commentHashHex: hex(d.subarray(45, 77)),
    status: d.readUInt8(77) === 0 ? "Active" : "Redacted",
    redactionReason: d.readUInt8(78),
    createdAt: Number(d.readBigInt64LE(79)),
    redactedAt: Number(d.readBigInt64LE(87)),
  };
}

// ProductStats: merchant(32) productIdHash(32) ratingCounts(5xu32) redactedCounts(5xu32) totalReviews(u32) bump(1)
export function decodeProductStats(data) {
  if (data.length < 117) throw new Error("ProductStats data is too short: " + data.length);
  const d = Buffer.from(data);
  const arr = (off) => Array.from({ length: 5 }, (_, i) => d.readUInt32LE(off + i * 4));
  return { ratingCounts: arr(72), redactedCounts: arr(92), totalReviews: d.readUInt32LE(112) };
}
