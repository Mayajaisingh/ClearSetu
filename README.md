# ClearSetu — MSME Trade Credit & Invoice Clearing Network

ClearSetu is a full-stack MVP for Indian B2B MSMEs. It covers:

- **OTP-backed purchase orders** with a part-advance / trade-credit split and bill photos
- A **dynamic discount calculator** that pays the discounted amount now (Razorpay) or through a **30-day NBFC micro-loan**, including recovery loans on overdue or defaulted bills
- **Two-party discount approval**: a discount only applies after one side proposes it (buyer requests / seller offers) and the other side approves it. Discounted Razorpay payments, NBFC micro-loans and the overlap bridge all use the agreed % (enforced on the server)
- A **cashflow overlap bridge**
- An **outstanding loans** tracker
- In-app **notifications**
- A **recovery consultant** workflow: free first steps, then a paid action that needs explicit consent

**Stack:** Node.js + Express (`server/`), React + Vite + Tailwind + lucide-react (`src/`), Razorpay Test Mode with a built-in checkout simulator as fallback, and an in-memory data store (`server/store.js`).

## Demo accounts (password `Pass@1234` for all)

| Username | Business | Trust | Credit limit |
|---|---|---|---|
| `aarav_textiles` | Aarav Textiles (Aarav Sharma) | 840 | ₹15,00,000 |
| `bharath_fabrics` | Bharath Fabrics (Bharath Kumar) | 790 | ₹12,00,000 |
| `charu_garments` | Charu Garments (Charu Priya) | 880 | ₹18,00,000 |
| `deepak_traders` | Deepak Traders (Deepak Nair) | 640 | ₹8,00,000 |

The login screen has a **1-Click Fill & Login** button for each account.

## Run locally

```bash
npm install
npm run dev                  # Vite (5173) + API (3000) with hot reload
# or production mode:
npm run build && npm start   # http://localhost:3000
npm run smoke                # end-to-end API smoke test (spawns its own server)
```

## Deploy on Render

Create a **Web Service** (Node) with these settings:

| Setting | Value |
|---|---|
| Build Command | `npm install && npm run build` |
| Start Command | `npm start` |
| Environment variables (optional) | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (Razorpay **test** keys), `SESSION_SECRET` |

Render sets `PORT` automatically. Express serves `dist/` and falls back to `index.html` for client-side routes.

If the Razorpay keys are missing, the app uses a built-in Razorpay-style Test Mode checkout simulator, so a live demo never breaks.

## Demo walkthrough

1. **Aarav: Overlap Bridge.** PO-101 (Aarav owes Bharath ₹1,60,000 in 10 days) and PO-102 (Charu owes Aarav ₹2,00,000 in 15 days) leave a 5-day gap. Choose a 0.5–1.0% fee and click **Request Discount from Bharath Fabrics**. Log in as **Bharath**, open PO-101 (or the notification) and click **Approve**. Back as Aarav, click **Connect NBFC & Pay B**. The NBFC pays Bharath, and a loan due in 15 days appears under **Outstanding Loans**.
2. **Aarav: PO-103.** Enter OTP `0000`, then pay the ₹30,000 part-advance through Razorpay Test Mode. Request a discount in the calculator; after Charu approves it, use **Pay Right Away** or **30-Day Micro Loan**.
3. **Aarav: PO-104 (defaulted, 18 days late).** On the **Recovery Desk**, tick the 3 free steps, click "I tried these steps", accept the ₹1,499 quote, and pay. The case moves to `PROCESS_STARTED` with a timeline. Aarav can also **Offer a recovery discount** to Deepak from the PO.
4. **Deepak: PO-104.** Request (or accept Aarav's) recovery discount; once agreed, take the **Recovery Micro-Loan (Late-Settlement Option)**. The seller is paid the discounted amount today, and Deepak repays the NBFC in 30 days.
5. **Any user:**
   - **+ Create OTP Purchase Order**: attach a sample bill in one click.
   - **Collect Payment** / **Pay Now**.
   - **Mark Overdue** and **Simulate 1 Day Forward** to show how an invoice ages.
6. **Reset Demo** (top navbar) restores the seed data at any time.

## Notes

- Data lives in memory only. It resets when the server restarts or when you use **Reset Demo** (`POST /api/reset-demo`).
- Main API routes: `/api/login`, `/api/pos`, `/api/pos/:id/verify-otp`, `/api/pos/:id/discount-offer` (+ `/respond`, `/withdraw`), `/api/pos/:id/nbfc-micro-loan`, `/api/overlaps/:userId`, `/api/overlaps/finance`, `/api/payments/create-order`, `/api/payments/verify`, `/api/consultants/request`, `/api/notifications`, `/api/reset-demo`.
- No real money moves. All payments run in Razorpay Test Mode or the simulator.
