# Proof of a free-form product

## User request

> תבנה אפליקציה למשפחה עם רכב אחד שתתאם נסיעות, תזהה התנגשויות ותציע פתרון הוגן במקום להתווכח בקבוצת וואטסאפ.

## Product

**בדרך שלנו** is a Hebrew-first shared-car planner. Its interaction model is a weekly ride schedule, a request-resolution queue, and a local constraint-based planning assistant—not a generic dashboard or a renamed template.

## Scope and truthful AI description

The embedded assistant answers from the live schedule, detects overlapping intervals, and suggests a free interval based on the current bookings. It is a deterministic, local constraint-solving assistant (an expert-system style AI), not a hosted large language model. Its interface discloses that fact and that user data never leaves the device. This deliberately avoids paid inference and avoids sending personal schedules to a third party.

The app stores its state in the browser's `localStorage` on its own origin. It has no external dependencies, account connection, network API, or payment flow. The initial schedule is clearly marked as sample data.

## Run

Serve this directory over HTTP, for example:

```sh
python3 -m http.server 8080 --directory proof/freeform-product
```

Open `http://localhost:8080`. Browser storage is origin-specific; data survives reloads at the same origin. Clearing browser data or opening another origin starts a separate local copy.
