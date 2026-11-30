# PyroBot web app

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## AI incident summaries (optional local AI with Ollama)

Each incident on the Incidents page gets a 2–3 sentence summary from
`summarizeIncident()` in `src/lib/incident-summary.ts`.

- **With Ollama running:** the summary is written by a free local model, no API key needed.
  1. Install Ollama from https://ollama.com
  2. `ollama pull qwen3:1.7b` (the same Qwen3 1.7B model as Pyro's assistant chat)
  3. Keep Ollama running, then `npm run dev` and open http://localhost:3000/dashboard/incidents
- **Without Ollama** (like the deployed site): it uses a built-in template summary, so the page always works.

Settings (put them in `.env.local`, which is not committed):

| Variable | Default | What it does |
|---|---|---|
| `NEXT_PUBLIC_OLLAMA_URL` | `http://localhost:11434` | Where Ollama is running |
| `NEXT_PUBLIC_OLLAMA_MODEL` | `qwen3:1.7b` | Which Ollama model writes the summary |

The site has no server (it's a static export), so the summary is requested from the
**browser**. Ollama allows `localhost` pages by default. If you open the site from a
different address, start Ollama with that address allowed, e.g.
`OLLAMA_ORIGINS=https://your-site.vercel.app ollama serve`.

## AI confidence thresholds

`src/lib/ai-config.ts` holds `CONFIDENCE_THRESHOLDS`: open alerts from 50% to 80% sure turn a
station **yellow (watch)** on the map, 80% and up turn it **red (alert)**. Pyro still never lays
the fire blanket without a person tapping Confirm.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
