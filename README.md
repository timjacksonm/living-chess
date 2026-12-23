# Living Chess

Chess against the computer, fought by living animals on a floating piece of jungle.

![A lion wreathed in marigolds, with a mandrill and a meerkat beside him, on mossy stones in a dim rainforest](public/share.jpg)

Lions, lionesses, forest elephants, mandrills and okapis lead meerkats against mongooses. Play the Pride
or the Outcasts against six levels of computer, or play neither and watch two computers fight it out.
The hunts are real, and so is the blood.

Every model, texture and animation is made from nothing, with Python in Blender and code in three.js. The
sounds are free recordings, credited in [CREDITS.md](public/assets/CREDITS.md).

## Play it on your own computer

You need [Node 24](https://nodejs.org) and a fairly strong graphics card.

```bash
npm ci
npm run play
```

Add `?weather=shower` to the end of the address to start in the rain.

## Put it online

It's a plain static site, and it works from any folder of any host. It's big: a first visit downloads
about 100 MB.

**GitHub Pages.** In the repo's settings, open Pages and set the source to **GitHub Actions**. Then open
the Actions tab, pick **Pages** and press **Run workflow**. After that, every change to `main` goes live
by itself.

**Netlify.** Add a new project from this repo and press deploy. `netlify.toml` already has the settings.

**Anywhere else.** Run `npm run build` and upload the `dist` folder. For a picture in link previews, build
with the site's address: `SITE_URL=https://example.com/chess/ npm run build`.
