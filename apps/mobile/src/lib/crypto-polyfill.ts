import { getRandomValues } from "expo-crypto";

const g = globalThis as unknown as {
  crypto?: { getRandomValues?: typeof getRandomValues };
};

if (typeof g.crypto !== "object" || g.crypto === null) {
  g.crypto = {};
}

if (typeof g.crypto.getRandomValues !== "function") {
  g.crypto.getRandomValues = getRandomValues;
}
