This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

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

## UI and brand colours

[shadcn/ui](https://ui.shadcn.com/docs) is configured with the Radix Nova style and Tailwind CSS variables. Add components with:

```bash
npx shadcn@latest add card input
```

The light theme is defined in `app/globals.css`:

| Colour | Hex | Theme role |
| --- | --- | --- |
| Warm plum | `#56384F` | Text, headings, links and primary buttons |
| Soft coral | `#D78B7B` | Accents and small highlights |
| Warm ivory | `#F7F1E9` | Main background and primary button text |

Use semantic classes such as `bg-background`, `text-foreground`, `bg-primary`, and `bg-accent` so components inherit the theme. The exact brand colours are also available as `bg-brand-plum`, `bg-brand-coral`, and `bg-brand-ivory` (and other Tailwind colour utilities). Coral accents use a deeper plum for readable text. The theme stays light regardless of the system colour preference.

The shared header is in `components/site-header.tsx` and uses the supplied full logo at `public/branding/sharemyfantasy-logo.png`. The browser and Apple icons are in `app/favicon.ico`, `app/icon.png`, and `app/apple-icon.png`; Next.js generates their metadata automatically.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
