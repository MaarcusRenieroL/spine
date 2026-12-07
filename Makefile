.PHONY: install dev build typecheck lint test test-e2e up down logs bootstrap backup-db build-apk

install:
	pnpm install

dev:
	pnpm dev

build:
	pnpm build

typecheck:
	pnpm typecheck

lint:
	pnpm lint

test:
	pnpm test

test-e2e:
	pnpm test:e2e

up:
	docker compose --env-file .env -f docker/docker-compose.yml up -d

down:
	docker compose --env-file .env -f docker/docker-compose.yml down

logs:
	docker compose --env-file .env -f docker/docker-compose.yml logs -f

bootstrap:
	./scripts/spine-bootstrap.sh

backup-db:
	./scripts/spine-backup-db.sh

build-apk:
	./scripts/build-android-apk.sh
