# Project memory

## Product intent & audience

- Single-user personal finance PWA (installable), mobile-first, max content width 480px centered.
- Features: fixed monthly expenses, recurring bills, debts (open/paid, no partial payments), summary home page.
- Auth via Supabase email login so data stays private; per-user row-level security.
- Data in Supabase tables: `fixed_expenses`, `bills`, `debts`. No camera bill scanning or push notifications (deferred).

## Brand personality & voice

- Modern, clean, calm. Arabic-first tone; concise UI labels via i18n files (ar/fr), no hardcoded strings.

## Visual design & UX direction

- Cards with 16–20px rounded corners, muted/calmed palette, primary blue accent.
- One dark card on home for "total" (fixed expenses + recurring bills + debts on me), with the three breakdown lines beneath.
- Bottom nav: Home, Expenses, Bills, Debts, Settings.
- Status badges: overdue (red), due soon (orange), upcoming (neutral).
- Full RTL/LTR mirroring on language switch (icons, arrows, alignment); default language from browser.
- Money always formatted as "6 400 DA" (space thousands separator); currency is fixed DZD, read-only in settings.
- Toast feedback patterns; sh Strike-through name on settled debts before archiving.

## Decisions, constraints & rationale

- Rent counted once, under bills (not expenses).
- Debts "on me" count toward total; "for me" do not.
- Expenses: 3 categories (food, work, clothing), amounts recur monthly until changed; show "last changed: month", live total, save button disabled until changes.
- Bills: 8 types (electricity, water, internet, phone, rent, bank interests, sadaqa, other); "other" requires free-text name + optional icon (star, car, heart, school, cart, sport) + suggestions from previously used names.
- Due day 1–31 optional, clamped to last day of shorter months; reminder = manual integer 0–30 days before due, only enabled when due day set.
- "Mark paid" marks bill paid and auto-creates next month's bill.
- Debts tabs: on me / for me / archive; settle button (different label per tab) archives the debt; add-debt suggests matching archive names, fills name only, never amount.
- No reminder-time setting exists; no partial debt payments.

## Open questions & assumptions

- Exact recurrence anchor for monthly bill creation (same due day, clamped) assumed.
- Reminder behavior currently display-only (no notifications yet); delivery mechanism TBD when notifications are added.
- Auth email verification/flow details not yet specified.