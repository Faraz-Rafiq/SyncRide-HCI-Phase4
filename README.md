# SyncRide — HCI Phase 4 

This is the Vercel migration of the team’s mobile-first high-fidelity application. It extends the existing prototype to city-wide shared travel: selectable or custom Pakistani cities, arbitrary pickup and drop-off points, city-aware route matching, selectable capacity, planned polls and instant rides. The interface follows the team’s original Figma high-fidelity design system: navy background, slate cards, sky-blue primary actions, teal secondary actions, Inter body text, Outfit headings, 16 px spacing and 12/16 px component radii. The Home screen retains the group-confirmation card and Plan a Ride / Ride Now actions in the original order; city controls and city-wide route suggestions extend the design without restricting it to campus rides. It is a fictional classroom demonstration, not a ride booking service.
Design and source
Figma design · Interactive prototype

Install dependencies with npm ci on Node.js 24. Run npm test to test the API. Use npx vercel dev with the project’s configured database environment variables to test locally. Never commit credentials or database contents.
Deployment
1. Import this folder as a Vercel project (Framework preset: Other, Node.js 24.x; output directory public). Alternatively deploy using the Vercel CLI from this folder.
2. Create a private Vercel Blob store and connect it to the project. Vercel supplies BLOB_READ_WRITE_TOKEN automatically. Do not expose this value in Git or frontend code. Alternatively, a remote Turso SQLite database may be used when the Blob token is absent.
3. Redeploy with the production environment variables. The API initializes the eight SQLite tables and fictional demo records on first request. The database is a private SQLite snapshot in Blob storage, read consistently and updated with ETag conditional writes to prevent concurrent lost updates. Vercel's ephemeral filesystem is used only for temporary transactions.
4. Open the deployment and test login, T1, T2 and T3. The preceding ChatGPT Sites deployment remains unchanged and uses a separate database. This snapshot approach is intended for small classroom demos, not high-volume production services.
Demo accounts
- Ayesha: ayesha@example.test
- Ali: ali@example.test
- Sara: sara@example.test
- Password for demo accounts: DemoRide123
Use fictional personal information only, including dummy CNIC 0000000000000, fictional phone 03000000099, and an example.test email. OTP, provider dispatch and pricing are simulated. No real bookings are made. Safety report attachments are disabled in hosted mode. Sample city polls are seeded daily without overwriting existing accounts or trips. Campus routes remain optional legacy examples. You can enter any city and manually enter pickup/destination; map routing and external dispatch are not integrated.
Verification
 npm test on Node.js 24 runs fourteen API tests: four full workflows against local libSQL and the same workflows against Node SQLite with a simulated private Blob store, plus concurrency, city filtering, city-aware matching, custom-city instant rides, cancellation, profile preferences and nested API routing. All fourteen passed. The production URL https://syncride-hci-phase4.vercel.app was verified in the browser. On the live site, Ayesha joined a Lahore poll, inspected the group and confirmed her spot; a custom Bahawalpur instant ride was created, Ali requested to join, Ayesha approved him, both riders confirmed, and the simulated driver details and cross-account group chat were verified. Existing database records remain intact. Select your city and click Apply to browse its rides.

public/ holds the original hosted frontend; api/ contains the Vercel function, lib/ contains API logic and the database adapter. docs/Demo-script.md contains an earlier presentation plan. The final Phase 4 demo is a 3:35 silent edited walkthrough of genuine live browser captures.
Phase 4 team contributions
- M Abdullah: Sections 1–2 — group details and design system.
- Anass Khan: Sections 3–4 — hi-fi design exploration, critique and screen documentation.
- Shawal Hussain: Sections 5–6 — states, feedback, error handling and Figma prototype.
- M Faraz Rafiq: Sections 7–8 — working application, backend integration, testing, deployment, requirements coverage and Phase 5 readiness.
The assignments follow the team’s original Phase 4 contribution table. Each member should verify their contribution and be ready to demonstrate and explain the full application.
`public/` holds the original hosted frontend; `api/` contains the Vercel function, `lib/` contains API logic and the database adapter. `docs/Demo-script.md` contains a four-member presentation plan.
