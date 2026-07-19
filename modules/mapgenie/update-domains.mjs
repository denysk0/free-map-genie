import fs from "node:fs/promises";

const endpoint = "https://mapgenie.io/api/v1/games";
const output = new URL("./domains.json", import.meta.url);

const validateGames = (value) => {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("Invalid MapGenie games response");
  }
  for (const game of value) {
    if (
      typeof game !== "object" ||
      game === null ||
      typeof game.config?.url !== "string"
    ) {
      throw new Error("Invalid MapGenie games response");
    }
  }
  return value;
};

const requestGames = async () => {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(endpoint, {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        throw new Error(`MapGenie API returned ${response.status}`);
      }
      return validateGames(await response.json());
    } catch (error) {
      lastError = error;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      }
    }
  }
  throw lastError;
};

const games = await requestGames();
const domains = Array.from(
  new Set(games.map((game) => new URL(game.config.url).hostname))
).sort();

await fs.writeFile(
  output,
  `${JSON.stringify({ version: 1, domains }, null, 2)}\n`,
  "utf8"
);
console.log(`Updated ${domains.length} MapGenie domains.`);
