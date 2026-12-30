import argon2 from "argon2";

export function hashStaffPassword(password: string) {
  return argon2.hash(password, { type: argon2.argon2id });
}

export function verifyStaffPassword(passwordHash: string, password: string) {
  return argon2.verify(passwordHash, password);
}
