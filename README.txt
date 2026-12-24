FrameMarket Admin Dashboard Update

Replace these two files in the GitHub repository, preserving paths:
1) src/server.js
2) public/admin.html (new file)

Then wait for Render auto-deploy. Open https://YOUR-SERVICE.onrender.com/admin
Log in with ADMIN_EMAIL and ADMIN_PASSWORD from Render Environment.

This is an initial admin dashboard. It supports admin login, uploading supported product files, listing/deleting products, and viewing orders. It is NOT production-ready for real sales. Render free local disk and SQLite are ephemeral; use persistent storage/database before relying on uploaded products. Payment fulfillment still needs signed webhook verification before taking real payments.
