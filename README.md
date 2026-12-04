# GLAMIFY

Full-stack makeup and beauty shopping experience built with React, Vite, Express, Mongoose and MongoDB.

## Setup

1. Install dependencies:
   - `cd client && npm.cmd install`
   - `cd ../server && npm.cmd install`
2. Copy `.env.example` to `.env` and set `MONGODB_URI`.
3. Start MongoDB locally.
4. Seed demo data:
   - `cd server`
   - `npm.cmd run seed`
5. Run servers:
   - API: `cd server && npm.cmd start`
   - Web: `cd client && npm.cmd run dev`
6. Open `http://localhost:5173`.

## Demo accounts

- Admin: `admin@glamify.com` / `Admin@123`
- Customer: `customer@glamify.com` / `Customer@123`

## Included

- 36 seeded products across 12 categories
- Database-backed auth, catalog, cart, wishlist, coupons, checkout, orders and reviews
- JWT httpOnly-cookie authentication and server-side admin role protection
- Zod validation, Helmet, CORS allow-list, auth rate limiting and secure password hashing
- Local review photo upload support
- Server pricing verification, stock-aware cart and atomic stock decrement
- 7-day guarantee wallet credit cron and order timeline
- Responsive product, category, checkout, account and admin interfaces

## Notes

The checkout uses the simulated payment flow when Razorpay keys are not configured. Configure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` for live test-mode integration. Nodemailer/SMTP credentials are optional; without them the app still works and reset delivery is a production integration point.
