# HighlightFlow AI

A Next.js app-router MVP for an AI sports highlight generator. The app keeps the original product flow, but now it is organized as a React codebase that is easier to grow into a real startup product.

## Current stack

- Next.js 13 app router
- React 18 client-side experience
- Plain CSS in `app/globals.css`
- Local browser storage for saved projects

## Main features

- Upload and review local sports footage
- Paste transcript or event-log text for AI-style moment detection
- Switch between highlight profiles like flashy, balanced, storytelling, and defense-first
- Tune clip windows with pre-roll and post-roll controls
- Search, score, and curate detected highlight moments
- Build a reel queue and preview clips as a sequence
- Autosave projects locally and export them as JSON

## Important files

- `app/layout.js` app shell metadata and global layout
- `app/page.js` home route
- `components/highlightflow-app.js` main client-side product logic
- `app/globals.css` design system and responsive layout
- `package.json` Next.js scripts and dependencies

## How to run

This environment originally targeted a newer Next.js version, but the project is now pinned to a setup that works with Node.js 18.12.1. To run it:

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`.

## Deploy

The simplest deployment target is Vercel.

1. Push this folder to GitHub
2. Go to [vercel.com](https://vercel.com)
3. Import the GitHub repository
4. Keep the default Next.js settings
5. Click Deploy

If you want to deploy from the terminal instead, install the Vercel CLI on your machine and run:

```bash
npm install -g vercel
vercel
```

Then for production:

```bash
vercel --prod
```

## Legacy static prototype

The original static prototype files are still here:

- `index.html`
- `styles.css`
- `app.js`

They are useful as a fallback demo, but the React/Next version is now the main app direction.

## Next production steps

1. Add authentication and saved cloud projects
2. Add a backend API for uploads and project persistence
3. Add OpenAI-powered transcript analysis and clip summaries
4. Add FFmpeg-based server rendering for real downloadable highlight videos
5. Add branded templates for TikTok, Reels, and YouTube Shorts
