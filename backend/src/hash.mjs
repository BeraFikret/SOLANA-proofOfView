// ProofReview yorum hash'i. Spec'teki test vektörleriyle doğrulandı.
// hash = SHA-256( "proofreview:v1:" || u32 big-endian(metin bayt uzunluğu) || metin(utf8) || reviewPDA(base58 metin) || salt(32 bayt) )
import { createHash } from "node:crypto";

export const normalizeComment = (raw) => raw.trim().normalize("NFC");

export function commentHash(text, reviewPdaBase58, salt) {
  const t = Buffer.from(text, "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(t.length);
  return createHash("sha256")
    .update(Buffer.from("proofreview:v1:", "utf8"))
    .update(len)
    .update(t)
    .update(Buffer.from(reviewPdaBase58, "utf8"))
    .update(Buffer.from(salt))
    .digest();
}
