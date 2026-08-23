# AI Ticket Triage API - Technical Demo

> Self-initiated technical demonstration. It is not a client project and uses no client data.

A dependency-free Node.js API that routes support tickets deterministically, marks uncertain or urgent decisions for human review, and verifies incoming webhooks with a constant-time HMAC comparison.

## Run

Requires Node.js 20+. Run: `npm start`.

## Endpoints

- `GET /health` - service status
- `POST /v1/tickets/triage` - route a ticket from title and description
- `POST /v1/webhooks/ticket` - accepts an HMAC-SHA256 signed ticket when `WEBHOOK_SECRET` is set

## Design notes

The classifier is intentionally deterministic and audit-friendly. Low-confidence and urgent outcomes require human review. For production, add authentication, rate limiting, persistence, monitoring, and an adapter for the chosen AI provider.
