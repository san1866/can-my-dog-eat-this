# Can my dog eat this?

Snap a food or an ingredient label and get a safe, caution, no or not-sure answer for your own dog. Made for first-time dog owners.

- **Core feature:** photo (or typed food) to verdict, using the dog's breed, age, weight and allergies.
- **Already eaten it?** A short form turns into a note the owner can copy or send to a vet on WhatsApp. It states facts, marks unknowns and never diagnoses.
- **Dog profile** and **daily care checklist**, saved in the visitor's browser. No login, no database.

## Put it online with Vercel

1. Make a key at <https://aistudio.google.com/apikey>. Keep it private. Use a project on the free tier: a project with billing linked but no credit is refused.
2. Sign in at <https://vercel.com> with GitHub, choose **Add New > Project** and import this repository.
3. Under **Environment Variables**, add the name `GEMINI_API_KEY` and paste the key as the value.
4. Choose **Deploy**. Leave every other setting as it is.

If you add or change the key later, redeploy: old deployments keep the old value.
To check that the key is set, open `/api/check` on your live link. It should say `"aiReady":true`.

## How an answer is made

1. The browser shrinks the photo, which also removes location data, and sends it to `api/check.js`.
2. `lib/gemini.js` asks Gemini to name the food, read the ingredients and judge them for this dog. If one free model is out of quota, it tries the next.
3. `lib/verdict.js` applies the fixed list in `lib/toxic-foods.js` and the dog's allergies. These can only make the answer stricter. Each rule carries the page it rests on, which the result links to.
4. An unclear photo, a pack with no readable ingredient list, or low confidence becomes "Not sure".

**Known limit:** the fixed list works on what the AI reads and what the owner types. If the AI misses an ingredient in a photo, the list can't catch it. That is why the result shows what was found and lets the owner correct it.

## Run it on a computer

Needs Node 22 or newer. Copy `.env.example` to `.env`, add your key, then:

```
npm run dev
npm test
```

`GEMINI_MODEL` is optional: a comma-separated list of models to try, in order.
