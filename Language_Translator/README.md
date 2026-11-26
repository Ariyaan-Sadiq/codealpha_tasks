# Language Translator

A small web app: enter text, choose source and target languages, get the translation, then copy it or hear it read aloud.

**🚀 Live Demo:** [https://language-transator.onrender.com](https://language-transator.onrender.com)

## Run it

Requires Node 18 or newer. No packages to install.

```bash
cd translator
node server.js
# open http://localhost:3000
```

With no configuration it uses the free MyMemory API (no key, 500 characters per request, good for trying it out).

## Use Google or Microsoft

The server holds the API key, so it never reaches the browser.

**Google Cloud Translation (Basic, v2)**
1. Enable the Cloud Translation API in a Google Cloud project and create an API key.
2. `GOOGLE_API_KEY=your-key node server.js`

**Microsoft Translator**
1. Create a Translator resource in Azure and copy its key and region.
2. `AZURE_TRANSLATOR_KEY=your-key AZURE_TRANSLATOR_REGION=your-region node server.js`

If both are set, Google is used. Both allow text up to 5,000 characters here (change `MAX_CHARS` in `server.js`).

## Files

- `server.js` serves the page and exposes `POST /api/translate` with `{ text, source, target }`. Use `source: "auto"` to detect the language.
- `public/index.html` is the interface: language pickers, swap button, character count, copy button, and text-to-speech through the browser's built-in voices.

## Notes

- Text-to-speech depends on the voices installed in your browser or OS; a language with no voice may stay silent.
- To add a language, add its code to the `LANGS` list in `public/index.html`.
