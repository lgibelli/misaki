// The package ships misaki's own lexicons (../misaki/data), copied in when it's packed or installed from the repo.
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
for (const name of ['us_gold.json', 'us_silver.json', 'gb_gold.json', 'gb_silver.json']) {
  copyFileSync(new URL(`../../misaki/data/${name}`, import.meta.url), new URL(`../data/${name}`, import.meta.url));
}
