# FrameMarket

**Everything Digital. One Marketplace.**

FrameMarket is a starter project for a marketplace where people can discover, buy and sell digital products: photography, AI-generated artwork, PDFs, eBooks, graphic designs, logos, brand identities, illustrations, templates, fonts, icons, and other digital assets.

## Included in this starter

- Responsive public storefront
- SQLite product catalogue
- Admin login using environment variables
- Admin product upload for JPG, PNG, WEBP and PDF
- Private original file storage
- Blurred/watermarked image previews
- Basic product deletion
- Admin payment-method records (configuration placeholders)
- Optional Stripe Checkout integration
- Basic order list and time-limited download links

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env`.
3. Set a strong `SESSION_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
4. Install dependencies: `npm install`
5. Start: `npm start`
6. Open `http://localhost:3000`

Do not commit `.env`, payment secrets, customer data, or private original files to GitHub.

## Important: not production-ready

This is a development starter, not a complete or audited commercial marketplace. Before accepting real customers or money, implement and test at least:

- Signed Stripe webhook fulfilment (the included verification endpoint is a demonstration and is not sufficient as the sole production payment authority).
- CSRF protection, stronger session controls, admin MFA, secure password management and audit logs.
- Cloud object storage, backups, malware scanning, file validation and download abuse controls.
- Customer accounts, refunds, invoices, tax/VAT handling, privacy policy, terms, licence terms and rights/ownership checks.
- Payment-provider availability and legal compliance for the actual country where the business is established.
- PDF preview generation, seller onboarding, multi-vendor payouts and dispute handling if required.

The included payment-method screen/API stores configuration records only; it does not make a provider available or create a working payment integration. Stripe requires a supported business country and verified account. Never use false country or identity details.

## Product rights

Only upload content you created or have explicit permission and commercial resale/licensing rights to distribute. Do not copy images or files from the internet merely because they are publicly viewable.

## Suggested next development stages

1. Set up the repository and run the starter.
2. Build a secure admin dashboard and product upload interface.
3. Add licence selection and customer checkout.
4. Complete payment webhook and protected delivery.
5. Add seller accounts, payouts, moderation and legal pages.
