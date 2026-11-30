# Ozimek municipality dashboards

`strzelcu/gmina-ozimek-dash` is the source for the catalogue of Ozimek and its 13 villages. Each locality has its own dashboard with weather, air quality, IMGW warnings and water gauges, and municipal waste collection dates. [Official catalogue](https://strzelcu.github.io/gmina-ozimek/) · [Szczedrzyk dashboard](https://strzelcu.github.io/gmina-ozimek/szczedrzyk/)

The dashboards run without visitor analytics or activity tracking. The browser stores recent forecasts, readings and warnings locally to keep data available when a source is temporarily unavailable. [Report an issue](https://github.com/strzelcu/gmina-ozimek-dash/issues)

## Repository layout

| Path | Purpose |
| --- | --- |
| `dashboard/` | Application and its npm package |
| `dashboard/localities/` | One YAML configuration per locality |
| `dashboard/pszok.yaml` | Municipal recycling centre details |
| `dashboard/src/` | Shared catalogue, dashboard and footer components |
| `dashboard/scripts/` | Configuration checks, data snapshots and static build |
| `dashboard/tests/` | Unit, calendar import and browser tests |
| `dashboard/skills/ozimek-dashboard/` | Instructions, schema and example for adding a locality |
| `redirect/index.html` | Shared redirect for the old Szczedrzyk URLs |

## Local development

Run these commands with Node.js 24 from the repository root.

```sh
npm ci --prefix dashboard
npm run check --prefix dashboard
npm run build --prefix dashboard
npm run preview --prefix dashboard
```

Open `http://localhost:4173/gmina-ozimek/` to preview the built catalogue and locality pages. Run `npm run data --prefix dashboard` before the build to include optional data snapshots. [Dashboard guide and test commands](dashboard/README.md) · [Instructions for adding a locality](dashboard/skills/ozimek-dashboard/SKILL.md)

## Publishing

The Pages workflow in `strzelcu/strzelcu.github.io` builds a pinned source commit and publishes the catalogue at `/gmina-ozimek/`. To release a new version, update the pinned commit in a pull request to the hosting repository. Configuration validation, unit tests, calendar imports and Playwright checks must pass before publication. Revert the hosting release commit to restore the previous version and its build settings. [Production workflow](https://github.com/strzelcu/strzelcu.github.io/blob/main/.github/workflows/pages.yml)

The hosting workflow serves `/szczedrzyk/` as a redirect to the published Szczedrzyk dashboard. This repository runs the same checks and publishes that redirect at its own Pages address, `/gmina-ozimek-dash/`. The canonical catalogue and locality URLs use `/gmina-ozimek/`. [Source repository workflow](.github/workflows/pages.yml)

## License

The dashboard project is licensed under the MIT License. [License text](LICENSE)

The bundled shadcn stylesheet is distributed with its own license notice. [shadcn license notice](dashboard/src/vendor/shadcn-tailwind-4.13.0.LICENSE.md)
