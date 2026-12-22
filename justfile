# OPTCG DB — task runner

# Build for production
build:
	cd app && npm run build

# Start dev server
dev:
	cd app && npm run dev

# Lint
lint:
	cd app && npm run lint

# Pull latest punk-records, re-seed DB, and compress it for the app
seed:
	cd vendor/punk-records && git pull
	python3 seed.py --clean
	cd app && npm run db

# Compress existing DB for the app (after manual re-seed)
cpdb:
	cd app && npm run db

# Scrape Yuyu-tei prices into app/public/prices.json and commit it if changed (all sets, or: just prices op16 st21)
prices *sets:
	python3 scrape_prices.py {{ if sets == "" { "" } else { "--sets " + sets } }}
	git diff --quiet HEAD -- app/public/prices.json || git commit -m "chore: update prices" -- app/public/prices.json
