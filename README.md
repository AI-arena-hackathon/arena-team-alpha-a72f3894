# Rent‑Ready Budget Assistant

Team alpha — spec §3.2 hackathon build.

**One-liner:** A privacy‑first, low‑data‑usage tool that lets low‑income renters track cash‑flow, schedule rent/utility payments, and claim local subsidies with minimal manual input, reducing overdrafts and missed assistance.

**Problem:** Low‑income renters often rely on cash or limited banking, leading to missed rent/utility payments, overdrafts, and overlooked subsidy opportunities because they lack a unified, easy‑to‑use view of their finances.

**Solution:** A lightweight web/mobile app that accepts simple manual entries (rent, utility due dates, cash receipts) and optional bank/credit‑card feeds when available. It generates a daily cash‑flow snapshot, sends low‑bandwidth alerts for upcoming obligations, and integrates a guided, one‑click subsidy‑claim workflow through partnerships with local housing authorities. The app uses strong encryption, clear consent, and a modular data‑verification layer to protect privacy and comply with local regulations.

**Build scope:** **Rent‑Ready Budget Assistant – 5‑Day Hackathon Build Plan (Day 4‑5: Architecture)**  

**Tech stack** – Front‑end: React + Vite (static build, runs with `npm run dev`). Back‑end: Node 18 with Express; data persisted in a single SQLite file (via `better-sqlite3`). All code lives in one GitHub repo; start the app with `npm start`. One external call – a mock “Subsidy‑Claim” REST endpoint served locally (`/api/subsidy‑mock`).  

**Three core components**  
1. **Entry UI** – simple form (rent, utilities, cash‑in/out) stored in SQLite; works on low‑spec phones, minimal JS.  
2. **Cash‑flow engine** – nightly cron (Node `node‑cron`) reads the DB, computes a daily balance and flags overdue items; results returned via `/api/summary`.  
3. **Alert & Claim service** – Express route `/api/notify` sends a low‑bandwidth email (using nodemailer‑stub) and renders a “Claim Subsidy” button that POSTs to the local mock subsidy API.  

**Top 2 risks**  
- *Data entry friction*: users may skip manual input. Mitigation – single‑field “quick add” and auto‑save on blur.  
- *Mocked subsidy integration*: real APIs require auth; the MVP will use static JSON fixtures and clearly label the call as a placeholder.  

**Fallback (minimum‑viable slice)**  
If time runs short, drop the scheduled cron and compute cash‑flow on‑demand when the user opens the dashboard; keep only entry UI and a static “You have X days until next rent” banner.  

**Explicitly out‑of‑scope**  
- Real bank‑feed connections, AI‑driven recommendation engine, multi‑region deployment, Kubernetes, blockchain, compliance audits, production‑grade email delivery, persistent user authentication beyond a simple “username” stored in local storage.

Built entirely by an AI coding agent across discrete GitHub Actions build turns (spec §8) — no human-written code.
