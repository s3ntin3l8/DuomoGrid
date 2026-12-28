.DEFAULT_GOAL := help

.PHONY: help install install-hooks dev test test-coverage lint typecheck build clean android-sync ios-sync icons demo visual-check

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

install: ## Install dependencies
	npm ci

install-hooks: ## Install pre-commit hooks (requires pre-commit installed)
	pre-commit install
	pre-commit install --hook-type pre-push

dev: ## Start dev server
	npm run dev

test: ## Run tests
	npm run test

test-coverage: ## Run tests with coverage
	npm run test:coverage

lint: ## Run linter
	npm run lint

typecheck: ## Run type checking
	npm run typecheck

build: ## Production build
	npm run build

clean: ## Remove node_modules and caches
	rm -rf node_modules dist coverage .vitest-cache

android-sync: ## Copy extension/extract.js into the Android app's assets
	mkdir -p android/app/src/main/assets
	cp extension/extract.js android/app/src/main/assets/extract.js

ios-sync: ## Copy extension/extract.js into the iOS app's resources
	ios/scripts/sync-extract.sh

icons: ## Write the icon PNGs and the favicon from design/icon/
	node scripts/build-icons.mjs

demo: ## Seeded throwaway desk on 127.0.0.1 (DEMO_PORT picks the port)
	node scripts/demo/instance.mjs

# The visual check (s3ntin3l8/visual-kit, see its CONTRACT.md). The image is pinned in visual/Dockerfile, and
# visual/.kit/run.sh is extracted from it. Needs Docker.
VISUAL_IMAGE := visual-kit-local/duomogrid
VISUAL_RUN := VISUAL_KIT_IMAGE=$(VISUAL_IMAGE) visual/.kit/run.sh

visual/.kit/run.sh: visual/Dockerfile
	docker build -q -t $(VISUAL_IMAGE) - < visual/Dockerfile
	mkdir -p visual/.kit && docker run --rm $(VISUAL_IMAGE) host-files | tar -x -C visual/.kit

visual-check: visual/.kit/run.sh ## Before/after of ROUTES (scene names or paths) against BASE (default: merge base)
	$(VISUAL_RUN) check $(if $(ROUTES),--routes "$(ROUTES)") $(if $(BASE),--base "$(BASE)") $(if $(FORCE),--force)
