# vatshal-website

Personal site for Vatshal Srivastav: resume first, with a section offering advisory work to quantum startups.

Plain HTML, CSS and JavaScript. There is no build step and nothing to install.

## Files

- `index.html` holds all the content. Edit text here.
- `styles.css` holds the design tokens (colours, type scale) at the top, then layout.
- `main.js` runs the theme switch and the contact form.
- `scenes.js` draws the interactive hero figure, with three scenes: Laguerre–Gauss light modes, a distance-5 surface code (click a qubit to add an error and see the syndrome), and a metropolitan quantum network around Delft (click two sites to entangle them through entanglement swapping). Nothing moves by itself when the visitor's system asks for reduced motion.
- Themes: the site follows the visitor's system light or dark setting. The header switch (System, Light, Dark) overrides it, and the choice is remembered. Dark colours are under `:root[data-theme="dark"]` in `styles.css`.
- `assets/` holds the portrait, the favicon and the downloadable CV.

## Preview locally

Open `index.html` in a browser, or serve the folder:

```
npx serve .
```

## Publish for free

- **GitHub Pages:** push this folder to a repository, then Settings › Pages › deploy from the `main` branch.
- **Netlify or Cloudflare Pages:** drag the folder onto the dashboard.

## Contact form

The form in the contact section sends through [Web3Forms](https://web3forms.com) (free, 250 messages a month). The hidden `access_key` field in `index.html` decides which inbox receives them; the key is safe to be public, as it can only deliver mail to that inbox.

- Replies: each email has the sender's address set as reply-to, so pressing Reply answers them.
- Spam: bots that tick the hidden `botcheck` box are discarded.
- To send to a different inbox, get a new key at web3forms.com and replace the `access_key` value.

## To do before going live

- Replace `assets/Vatshal_Srivastav_CV.pdf` with a version without your phone number, if you don't want it public.
- Add a booking link (Cal.com or Calendly) to the contact section if you want intro calls.
- Check the advisory section against your Qblox employment contract (outside work, conflicts of interest).
