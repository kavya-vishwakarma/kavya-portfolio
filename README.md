# Kavya Vishwakarma — portfolio

An editorial portfolio with seven sections: Opening, Hero, About, Expertise, Selected Work, Experience, and Contact. The experience remains readable and navigable without WebGL.

## Stack

- React 19, TypeScript 7, and Vite 8 for the frontend
- Three.js based liquid-glass shader from the supplied prompt
- `threejs-components` liquid background, mounted only while Contact is near the viewport
- The supplied Glyph Portal for the Selected Work letter zoom; GSAP and ScrollTrigger for the desktop experience timeline
- Express and Google APIs for the optional server-side Drive publishing service

## Run locally

```sh
npm install
npm run dev
```

The frontend runs at Vite’s local URL. For the Drive API proxy, run the backend in another terminal:

```sh
cp .env.example .env
# Fill the Google Drive values described in docs/GOOGLE_DRIVE.md
npm run dev:server
```

Set the Drive root ID, rotated service-account credentials, and admin login in `.env`. The private publishing dashboard is at `/admin`. `npm run build` creates the static frontend in `dist/`; deploy the API separately and route `/api/*` to it. The Vite proxy is development-only. Run `npm run backup:sqlite` for a verified SQLite snapshot. See [docs/GOOGLE_DRIVE.md](docs/GOOGLE_DRIVE.md) for setup and deployment.

## Content status

Optimized WebP portraits used by the site are in `public/assets/images`. Original source photos and private development prompts stay local and are excluded from the repository. The transparent portrait is used in Hero; outdoor, seated, window, and side-profile photos are used in About, Experience, and Contact. Career titles and responsibilities, email, Instagram handle, and resume come from the supplied resume. The unredacted original resume is kept outside the project and is not included in the public build. Only publish a redacted resume after reviewing it for personal details.

## Structure

- `src/components` — navigation and shared UI
- `src/sections` — the seven page sections
- `src/three` — lazy contact water effect and future scene boundaries
- `src/animations` — GSAP setup
- `src/data` — verified content and capability copy
- `src/services` — typed public portfolio and private admin API clients
- `src/styles` — global styles and design tokens
- `public/assets` — supplied photographs, textures, and static files
- `server` — Drive inventory sync, SQLite approvals, authenticated admin API, and controlled asset delivery
- `docs/GOOGLE_DRIVE.md` — Drive setup, publishing rules, and metadata format

## Performance and accessibility

The liquid Contact scene is lazy-loaded when that section nears the viewport, disposed when it leaves, and replaced with a static surface on small/coarse-pointer devices, reduced-motion settings, or WebGL failure. The glass shader has an image fallback. Motion respects `prefers-reduced-motion`; navigation and case-study dialogs are keyboard accessible. Images use descriptive alt text and lazy loading below the Hero.

The Experience timeline scrolls horizontally only on desktop; it becomes a vertical list on mobile. The Selected Work zoom is desktop-only and has a natural-scroll mobile layout.
