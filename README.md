# PhoneCheck — plata.kz

Cloudflare Pages application for creating private phone-sale estimates.

## Features
- Create an estimate with phone model, storage, price, WhatsApp number and address.
- Upload exactly two phone photos to the Cloudflare R2 bucket.
- Send only the private estimate URL through WhatsApp.
- Open a private estimate page with phone details and both photos.
- Show the “Сатасыз ба?” question 1.2 seconds after the estimate page opens.
- Save the customer's yes/no answer in R2.

## Cloudflare Pages setup
The Pages project must have an R2 binding named `PHONECHECK_R2` connected to the `phonecheck-applications` bucket.

Set the Pages build output directory to `/` (project root); no build command is required.

## Deploy
Connect this repository to the existing Pages project `plata-kz`, production branch `main`.

## Notes
Offer records and uploaded photos are stored in R2. Offer URLs contain a random UUID and should be shared only with the intended recipient.
