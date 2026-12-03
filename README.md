# CycloSense

Tropical cyclone pattern analysis, stage classification, track estimation and visualization.
Data Science project (Thapar Institute of Engineering and Technology) by Kashish Kumari and Jyotirmay Sapra.

**Educational simulation only.** All data is synthetic. Never use it for real weather or emergency decisions.

## Features

- Seeded synthetic infrared, microwave, wind and water vapor fields (64 x 64)
- Ten extracted features and a transparent rule-based classifier for six stages
- 24, 48 and 72 hour track estimate on a schematic regional map
- Simulator, live evaluation, advisory text and a simulated alert centre

**Built with:** TypeScript, React 19, Node.js, esbuild

Full details are in the [project report](docs/CycloSense_Project_Report.pdf).

## Screenshots

![Dashboard](docs/screenshots/01_dashboard.png)

| Simulator | Evaluation |
|---|---|
| ![Simulator](docs/screenshots/07_simulator.png) | ![Evaluation](docs/screenshots/08_evaluation.png) |

| Map | Surface wind channel |
|---|---|
| ![Map](docs/screenshots/02_map.png) | ![Wind channel](docs/screenshots/06_channel_wind.png) |

## Run it

Needs [Node.js](https://nodejs.org) 18 or newer. No `npm install` is needed to run the app.

- Windows: double-click `start.bat`
- macOS / Linux: `./start.sh`
- Or: `npm start`

Then open http://localhost:3000. Stop with Ctrl+C. If the port is busy, set `PORT=3001`.

| Command | What it does |
|---|---|
| `npm test` | 9 automated checks |
| `npm run evaluate` | 600-case evaluation and confusion matrix |
| `npm run build` | Rebuild `dist/` after editing code (run `npm install` first) |
| `npm run lint` | TypeScript type check (run `npm install` first) |

**After editing anything in `src/` or `server.ts`, run `npm run build`**; the app runs from `dist/`.

Optional AI text: copy `.env.example` to `.env` and set `GEMINI_API_KEY`. Without it a built-in bulletin is used.

## Layout

    server.ts              API and static server
    src/ml/engine.ts       generator, features, classifier, forecast, coast distance
    src/ml/evaluate.ts     confusion matrix and metrics
    src/ml/colormaps.ts    five colour schemes
    src/server/            advisory text, ZIP writer
    src/components/        dashboard panels and dialogs
    tests/                 automated checks

## API

`GET /api/health`, `GET /api/events`, `GET /api/events/:id`, `GET /api/events/:id/forecast`,
`POST /api/classify` (`{"stage":3,"seed":42}`), `POST /api/gemini/advisory` (`{"id":"..."}`), `GET /api/download-bundle`

## Results

600 synthetic cases, seeds `10000 + 100*stage + i`:

| Metric | This code | Project report |
|---|---|---|
| Accuracy | 31.00% (186/600) | 26.50% (159/600) |
| Macro F1 | 0.255 | 0.208 |

97% of predictions are within one stage of the generator label. The classifier uses hand-set rules, not a
trained model, and tends to predict one stage too high.

## How this differs from the project report

This code was rebuilt from the report's written description, not from the original repository.

- **Numbers:** the report's sample nominal winds, predicted stages (section 16) and forecast record
  (Appendix C) are reproduced exactly. Accuracy, F1, confusion matrix and feature values differ, because the
  report does not give every generator constant. **Quote the numbers your submitted code actually produces.**
- **Chosen here, not specified in the report:** blob, spiral, eye and noise constants, radius of maximum wind in
  pixels, T-number formula, coastal coordinates, approach-label boxes, demo events, advisory wording.
- **Libraries:** Node's built-in `http` instead of Express, esbuild instead of Vite, plain CSS instead of
  Tailwind and Lucide, a REST call instead of the Google GenAI SDK, an own ZIP writer instead of JSZip/FileSaver.
- **Evaluation screen:** computes metrics live instead of showing hardcoded benchmark cards.
- **Forecast trend:** chosen from the wind-threshold stage, not the image classifier's prediction.
- **Safety:** everything is labelled as simulated, demo storms have fictional names, alerts are never sent,
  and the server listens on this computer only (set `HOST=0.0.0.0` to expose it).
- **Sea temperature and wind shear sliders:** recorded only, as in the report; labelled as having no effect.
