# Pulse Log entry (appended via MCP `append_to_doc`)

Appended 30 Nov 2026, 5:33 pm IST after admin approval. Also appended to the connected Google Doc: yes.

## Arguments sent to the tool

```json
{
  "date": "2026-11-30",
  "top_themes": [
    "App glitches and failed orders in live market",
    "High brokerage and hidden charges",
    "Account/KYC issues and unhelpful support"
  ],
  "source_links": [
    "https://groww.in/pricing",
    "https://groww.in/calculators/brokerage-calculator"
  ],
  "weekly_pulse": "# Groww Weekly Product Pulse, Week of 2026-11-30\n\n**Top Themes**\n1. App glitches and failed orders in live market: App freezes or shows stale prices in market hours; orders and stop-losses fail or execute late. (4.1%)\n2. High brokerage and hidden charges: Brokerage, DP, MTF and GST charges feel high, unclear or hidden. (2.7%)\n3. Account/KYC issues and unhelpful support: KYC, detail changes and reactivations stall; support replies slowly without resolving issues. (2%)\n\n**What Users Are Saying**\n- \"A very useless app for trading often stuck and deliberately losing your money without noticing it.\"\n- \"ye loog charges bhout lete hai or other jese Zerodha,sahi ,dhan ye 10 rupee par order lete hai ye log 20 rupee se bhi jada lete hai per order\"\n- \"This company has the most pathetic customer service where you have to wait for minimum 2 days to get a reply and post waiting also the agents reply’s comes with attitude.\"\n\n**Key Observation**\nUsers read the full amount taken per trade as Groww's brokerage, though it likely includes STT, exchange fees, GST and stamp duty the order screen does not show clearly.\n\n**Action Ideas**\n1. Show an itemised charge breakdown (brokerage, STT, exchange fees, GST, stamp duty) on the order screen before confirmation.\n2. Investigate order and stop-loss failures in market hours; show clear in-app status for delayed or rejected orders.\n3. Add in-app status tracking for pending KYC, detail-change and reactivation requests, and monitor support response times.",
  "explanation_bullets": [
    "Brokerage is only one part of the total deducted per trade. All rates here are for equity orders (delivery and intraday). Groww's equity brokerage is ₹20 or 0.1% per executed order, whichever is lower, with a minimum of ₹5. Other charges, listed separately, make up the rest.",
    "For F&O orders, the Groww pricing page does not list a brokerage rate for resident users, so the equity rates here do not apply to F&O. The Brokerage Calculator has a separate F&O tab for estimating F&O charges.",
    "Regulatory and statutory equity charges include STT (delivery: 0.1% on buy and sell; intraday: 0.025% on sell), stamp duty (delivery: 0.015% on buy; intraday: 0.003% on buy), exchange transaction charges, SEBI turnover charges and IPFT.",
    "18% GST applies to brokerage, DP charges, exchange transaction charges, IPFT, SEBI turnover charges and auto square-off charges, among others. Equity delivery sells also carry a DP charge: depository ₹3.5 (₹3.25 for women) plus Groww ₹16.5 (₹0 below ₹100 debit value).",
    "Other charges can raise the total: ₹50 per open intraday position squared off by the system. Equity brokerage for orders placed using UPI Mandate balance is 1% of the order value, with no maximum cap.",
    "Brokerage is the fee a broker receives for facilitating a trade. The Brokerage Calculator splits estimated charges into 'Groww charges' and 'Non-Groww charges' (STT, exchange charges, SEBI fees, GST, stamp duty). Estimates are tentative; the contract note shows exact charges."
  ],
  "identified_fee_issue": "Brokerage (vs. total charges per trade): Users think the full amount taken per trade (e.g. ₹110 or ₹200 per order) is Groww's brokerage. That total probably also includes statutory charges such as STT, exchange fees, GST and stamp duty, which the order screen does not show clearly."
}
```

## As it appears in the doc

```text
Week of 2026-11-30

**Top Themes**
1. App glitches and failed orders in live market: App freezes or shows stale prices in market hours; orders and stop-losses fail or execute late. (4.1%)
2. High brokerage and hidden charges: Brokerage, DP, MTF and GST charges feel high, unclear or hidden. (2.7%)
3. Account/KYC issues and unhelpful support: KYC, detail changes and reactivations stall; support replies slowly without resolving issues. (2%)

**What Users Are Saying**
- "A very useless app for trading often stuck and deliberately losing your money without noticing it."
- "ye loog charges bhout lete hai or other jese Zerodha,sahi ,dhan ye 10 rupee par order lete hai ye log 20 rupee se bhi jada lete hai per order"
- "This company has the most pathetic customer service where you have to wait for minimum 2 days to get a reply and post waiting also the agents reply’s comes with attitude."

**Key Observation**
Users read the full amount taken per trade as Groww's brokerage, though it likely includes STT, exchange fees, GST and stamp duty the order screen does not show clearly.

**Action Ideas**
1. Show an itemised charge breakdown (brokerage, STT, exchange fees, GST, stamp duty) on the order screen before confirmation.
2. Investigate order and stop-loss failures in market hours; show clear in-app status for delayed or rejected orders.
3. Add in-app status tracking for pending KYC, detail-change and reactivation requests, and monitor support response times.

Fee issue: Brokerage (vs. total charges per trade): Users think the full amount taken per trade (e.g. ₹110 or ₹200 per order) is Groww's brokerage. That total probably also includes statutory charges such as STT, exchange fees, GST and stamp duty, which the order screen does not show clearly.
• Brokerage is only one part of the total deducted per trade. All rates here are for equity orders (delivery and intraday). Groww's equity brokerage is ₹20 or 0.1% per executed order, whichever is lower, with a minimum of ₹5. Other charges, listed separately, make up the rest.
• For F&O orders, the Groww pricing page does not list a brokerage rate for resident users, so the equity rates here do not apply to F&O. The Brokerage Calculator has a separate F&O tab for estimating F&O charges.
• Regulatory and statutory equity charges include STT (delivery: 0.1% on buy and sell; intraday: 0.025% on sell), stamp duty (delivery: 0.015% on buy; intraday: 0.003% on buy), exchange transaction charges, SEBI turnover charges and IPFT.
• 18% GST applies to brokerage, DP charges, exchange transaction charges, IPFT, SEBI turnover charges and auto square-off charges, among others. Equity delivery sells also carry a DP charge: depository ₹3.5 (₹3.25 for women) plus Groww ₹16.5 (₹0 below ₹100 debit value).
• Other charges can raise the total: ₹50 per open intraday position squared off by the system. Equity brokerage for orders placed using UPI Mandate balance is 1% of the order value, with no maximum cap.
• Brokerage is the fee a broker receives for facilitating a trade. The Brokerage Calculator splits estimated charges into 'Groww charges' and 'Non-Groww charges' (STT, exchange charges, SEBI fees, GST, stamp duty). Estimates are tentative; the contract note shows exact charges.

Sources:
https://groww.in/pricing
https://groww.in/calculators/brokerage-calculator

────────────────────────
```
