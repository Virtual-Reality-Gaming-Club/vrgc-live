# VRGC — Virtual Reality & Gaming Club | VIT Bhopal

Official website and digital portal for **VRGC (Virtual Reality & Gaming Club)** at **VIT Bhopal University**. A Next.js platform showcasing esports circuits, game development studio research, live tournament hubs, and verified event pass portals.

---

## Features

- **Flagship Event Portals (`/events`)**:
  - **GTA VI: Vice City Campus Showdown (`/events/gta6` & `/events/gta6/ticket`)**: Interactive 3D smart pass with Google Sign-In for Solo (Jason/Lucia) and Duo/Double Run members, PS5 station & slot details, and QR download (PNG/WebP).
  - **Code Heist (`/events/code-heist`)**: Solo, Duo, and Squad 3D flip-ticket with scannable QR code, PNG ticket download, and post-attendance **Get Your Squad Details** lookup.
- **Studio & Roster (`/about`)**: Dynamic member roster and DriftWall gallery hydrated from Firebase Firestore (`vrgc-form`).
- **Live Match Arena (`/live`) & Organizer Tools (`/tools`)**: Real-time match tracking and tournament fixture/bracket generator.
- **Community Citadel (`/community`)**: Direct hub for the official VRGC Discord server.
- **Interactive Navigation**: GSAP-powered staggered mobile drawer (`<StaggeredMenu />`) and physics-based scroll animations.

---

## Quick Start & Setup

### 1. Prerequisites

- **Node.js**: `v18.x` or higher (Node 20+ recommended)
- **npm** / **yarn** / **pnpm**

### 2. Clone & Install

```bash
git clone https://github.com/Virtual-Reality-Gaming-Club/vrgc-live.git
cd vrgc-live
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Firebase credentials (`vrgc-form` and `vrgc-main`):

```bash
cp .env.example .env.local
```

> **Note:** Never commit `.env.local` or any API keys to Git.

### 4. Run Local Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Tech Stack

- **Framework**: [Next.js 15](https://nextjs.org/) (Pages Router)
- **Language**: [TypeScript](https://www.typescriptlang.org/)
- **Animations**: [Motion](https://motion.dev/) (Framer Motion), [GSAP](https://gsap.com/)
- **Backend & Auth**: [Firebase Firestore & Auth](https://firebase.google.com/) (`vrgc-main` & `vrgc-form`)
- **QR Generation**: `qrcode`
- **Styling**: Vanilla CSS & CSS Modules

---

## Project Structure

```text
├── public/               # Static assets (GTA VI media, logos, portraits)
├── src/
│   ├── components/       # UI components (Gta6SmartTicket, DriftWall, Footer, etc.)
│   ├── config/           # Campaign & audio configuration
│   ├── context/          # React contexts (Gta6AudioContext)
│   ├── hooks/            # Custom hooks (useScrollAnimations)
│   ├── pages/            # Next.js routes (index, about, events, gta6, code-heist, live, community, tools)
│   ├── services/         # Firestore service wrappers (samvityaService, codeHeistService, membersService, etc.)
│   ├── styles/           # Global styles and CSS modules
│   ├── types/            # TypeScript interfaces
│   └── utils/            # Firebase client initialization & ticket helpers
└── .env.example          # Environment variable template
```

---

## Available Scripts

- `npm run dev` — Starts the local development server on port 3000.
- `npm run build` — Builds the application for production.
- `npm run start` — Starts the production server.
- `npm run lint` — Runs Next.js ESLint checks.

---

## Community & Connect

- **Discord**: [Join VRGC Discord](https://discord.gg/vrgc)
- **Instagram**: [@vrgc.vitb](https://instagram.com/vrgc.vitb)
- **YouTube**: [@vrgcvitb](https://youtube.com/@vrgcvitb)
- **LinkedIn**: [VRGC VIT Bhopal](https://www.linkedin.com/company/vrgc-vitb)
- **Institution**: [VIT Bhopal University](https://vitbhopal.ac.in)
