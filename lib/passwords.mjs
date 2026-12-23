// Shared by the app and scripts/reset-password.mjs.
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 2 ** 16;
/** @returns {Promise<Buffer>} */
const derive = (/** @type {string} */ password, /** @type {Buffer} */ salt, /** @type {number} */ cost) =>
  new Promise((resolve, reject) => scrypt(password.normalize("NFKC"), salt, 32, { N: cost, r: 8, p: 1, maxmem: 256 * cost * 8 }, (error, key) => (error ? reject(error) : resolve(key))));

/** @param {string} password */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt:${N}:${salt.toString("base64")}:${(await derive(password, salt, N)).toString("base64")}`;
}

/** @param {string} password @param {string} stored */
export async function checkPassword(password, stored) {
  const [, cost, salt, key] = stored.split(":");
  const expected = Buffer.from(key, "base64");
  return timingSafeEqual(await derive(password, Buffer.from(salt, "base64"), Number(cost)), expected);
}
